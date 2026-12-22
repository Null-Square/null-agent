import { randomUUID } from 'crypto';
import * as path from 'path';
import * as fs from '@/shared/fs/workspaceFs';
import { type SessionState, type SessionArtifact } from '../../domain/types';
import type { ArtifactServicePort } from '../../ports';
import { type SessionStore } from '../../application/core/SessionStore';
import type { StreamBroker } from '../../application/orchestration/streaming/StreamBroker';
import { type ArtifactRepository } from '@/domains/agent-brain/adapters/persistence';
import { type S3StorageService } from '@/shared/storage/S3StorageService';
import type { ResolvedConfig } from '@/config/configTypes';
import { logger } from '@/shared/logger';
import { CompletionBlockedError } from '../../domain/errors';
import type { SessionTraceRecorder } from '../telemetry';
import { createTimelineEntry } from '../../application/orchestration/utils/timelineEntries';
import { isStagingNoiseArtifactPath, normalizeArtifactRelativePath } from '@/shared/utils/artifact-path-filters';
import {
    remoteExecAdapter,
    type RemoteExecAdapter,
} from '@/domains/security-ops/runners/RemoteExecAdapter';
import {
    isScopeRunnerBinding,
    resolveRunnerSessionBinding,
    resolveRunnerWorkspaceKey,
} from '@/domains/security-ops/runners/runnerSession';
import { shouldRequireReportForSession } from '../../domain/workers/workerContracts';

const REMOTE_ARTIFACT_BASE_PATHS = ['summary.md', 'report.md', '.artifacts'] as const;

export class ArtifactService implements ArtifactServicePort {
    private readonly storageRoot: string;
    private readonly summaryFileName = 'summary.md';
    private readonly reportFileName = 'report.md';
    // REMOVED Dec 2025: keepLocalCopy - debug mirror feature removed
    private readonly log = logger.child({ scope: 'ArtifactService' });

    constructor(
        private readonly sessionStore: SessionStore,
        private readonly artifactRepository?: ArtifactRepository,
        storageRoot?: string,
        private readonly s3?: { bucket: string; client: S3StorageService },
        private readonly config?: ResolvedConfig,
        private readonly remoteExec: RemoteExecAdapter = remoteExecAdapter,
    ) {
        const resolvedRoot = storageRoot ?? config?.workspace.artifactStorageRoot;
        this.storageRoot = resolvedRoot
            ? path.resolve(process.cwd(), resolvedRoot)
            : path.resolve(process.cwd(), 'storage', 'artifacts');
        // REMOVED Dec 2025: keepLocalCopy - debug mirror feature removed
    }

    /**
     * Save artifacts using explicit output contract (Dec 2025).
     * 
     * PROVIDER-ALIGNED: Like Codex/Claude, only persist explicit outputs:
     * 1. Mandatory: summary.md, report.md (root-level)
     * 2. Allowlist: .artifacts/** directory
     * 3. Optional: files listed in .artifacts/publish.json manifest
     * 
     * This replaces recursive workspace scanning which was noisy and unpredictable.
     */
    async saveArtifacts(session: SessionState): Promise<void> {
        this.log.debug({ sessionId: session.id }, 'Saving artifacts for session (explicit contract)');
        await this.syncRemoteArtifactsIntoWorkspace(session);

        // CHANGED Dec 2025: Use explicit output contract instead of recursive scanning
        const sessionArtifacts = await this.collectExplicitArtifacts(session);
        await this.ensureSyntheticSummary(session, sessionArtifacts);
        // derive summary/report before mutating paths for S3
        await this.applyArtifactDerivedState(session, sessionArtifacts);
        if (this.s3) {
            await this.uploadToS3(session.id, sessionArtifacts);
        }

        session.artifacts = sessionArtifacts;
        this.sessionStore.set(session.id, session);
        await this.persistArtifactRecords(session.id, sessionArtifacts);
    }

    async flush(
        sessionId: string,
        _turnNumber: number,
        stream: StreamBroker,
        _recorder?: SessionTraceRecorder,
    ): Promise<{ hasSummary: boolean; hasReport: boolean }> {
        const latestSession = this.sessionStore.get(sessionId);
        if (!latestSession) {
            return { hasSummary: false, hasReport: false };
        }

        const previousArtifactFlags = this.isRecord(latestSession.flags?.artifacts)
            ? (latestSession.flags?.artifacts as Record<string, unknown>)
            : undefined;
        const hadSummary = previousArtifactFlags?.hasSummary === true;
        const hadReport = previousArtifactFlags?.hasReport === true;
        const requiresReportOutput = shouldRequireReportForSession(latestSession);
        let saveSucceeded = false;

        try {
            await this.saveArtifacts(latestSession);
            saveSucceeded = true;
        } catch (err) {
            this.log.warn({ err, sessionId }, 'Failed to save artifacts');
            stream.raw('warning', {
                code: 'artifact_persist_failed',
                message: requiresReportOutput
                    ? 'Artifacts were not durably persisted. Completion is blocked until persistence succeeds.'
                    : 'Run-local artifacts were not durably persisted for this turn. Resolve storage pressure if these artifacts are needed.',
            });
        }

        const artifacts = saveSucceeded ? latestSession.artifacts ?? [] : [];
        const hasSummary = artifacts.some((a) => a.originalName.toLowerCase() === this.summaryFileName);
        const hasReport = artifacts.some((a) => a.originalName.toLowerCase() === this.reportFileName);

        if (saveSucceeded && hasSummary && !hadSummary) {
            const summaryArtifact = this.findArtifact(artifacts, this.summaryFileName);
            stream.raw('timeline_event', createTimelineEntry({
                sessionId,
                kind: 'artifact',
                status: 'success',
                title: 'Summary ready',
                source: 'artifact',
                importance: 'medium',
                relatedIds: {
                    artifactId: summaryArtifact?.id,
                },
                metadata: {
                    filePath: summaryArtifact?.filePath,
                    originalName: summaryArtifact?.originalName,
                },
            }));
        }

        if (saveSucceeded && hasReport && !hadReport) {
            const reportArtifact = this.findArtifact(artifacts, this.reportFileName);
            stream.raw('timeline_event', createTimelineEntry({
                sessionId,
                kind: 'artifact',
                status: 'success',
                title: 'Report ready',
                source: 'artifact',
                importance: 'high',
                relatedIds: {
                    artifactId: reportArtifact?.id,
                },
                metadata: {
                    filePath: reportArtifact?.filePath,
                    originalName: reportArtifact?.originalName,
                },
            }));
        }

        if (requiresReportOutput && !hasSummary) {
            stream.raw('warning', {
                code: 'summary_missing',
                message: 'summary.md is required. Create or update it now.',
            });
        }

        return { hasSummary, hasReport };
    }

    /**
     * Collect artifacts using explicit output contract.
     * 
     * OUTPUT CONTRACT:
     * 1. Always: summary.md, report.md (root-level mandatory files)
     * 2. Allowlist: .artifacts/** (explicit outputs directory)
     * 3. Optional: files listed in .artifacts/publish.json manifest
     */
    private async collectExplicitArtifacts(session: SessionState): Promise<SessionArtifact[]> {
        const { workspaceDir } = session;
        if (!workspaceDir || !(await fs.exists(workspaceDir))) {
            return [];
        }

        const names = [
            this.summaryFileName,
            this.reportFileName,
            ...(await this.listArtifactsFolder(workspaceDir)),
            ...(await this.readPublishManifest(workspaceDir)),
        ];
        const stagingDir = path.join(this.storageRoot, session.id);
        await fs.mkdir(stagingDir, { recursive: true });
        const artifacts: SessionArtifact[] = [];
        for (const name of names) {
            const artifact = await this.stageArtifact(workspaceDir, name, stagingDir);
            if (artifact) artifacts.push(artifact);
        }

        this.log.info(
            { sessionId: session.id, artifactCount: artifacts.length, names: artifacts.map(a => a.originalName) },
            'Collected artifacts using explicit contract'
        );

        return artifacts;
    }

    private async syncRemoteArtifactsIntoWorkspace(session: SessionState): Promise<void> {
        const remoteRunner = this.resolveRemoteRunnerId(session);
        if (!remoteRunner || !session.workspaceDir || !(await fs.exists(session.workspaceDir))) {
            return;
        }

        try {
            const workspaceKey = resolveRunnerWorkspaceKey(session);
            const baseArtifacts = await this.remoteExec.fetchArtifacts({
                runnerId: remoteRunner,
                sessionId: session.id,
                workspaceKey,
                paths: [...REMOTE_ARTIFACT_BASE_PATHS],
            });
            await this.persistRemoteArtifacts(session.workspaceDir, baseArtifacts);

            const includePaths = await this.readPublishManifest(session.workspaceDir);
            if (includePaths.length === 0) {
                return;
            }

            const publishedArtifacts = await this.remoteExec.fetchArtifacts({
                runnerId: remoteRunner,
                sessionId: session.id,
                workspaceKey,
                paths: includePaths,
            });
            await this.persistRemoteArtifacts(session.workspaceDir, publishedArtifacts);
        } catch (error) {
            this.log.warn({ err: error, sessionId: session.id }, 'Remote artifact sync skipped');
        }
    }

    private async persistRemoteArtifacts(workspaceDir: string, artifacts: Map<string, Buffer>): Promise<void> {
        for (const [name, content] of artifacts) {
            const relativePath = normalizeArtifactRelativePath(name);
            if (!relativePath) {
                continue;
            }
            try {
                const destination = fs.pathInside(workspaceDir, relativePath);
                await fs.mkdir(path.dirname(destination), { recursive: true });
                await fs.writeFile(destination, content);
            } catch (error) {
                this.log.warn({ err: error, path: relativePath }, 'Failed to persist remote artifact file');
            }
        }
    }

    /**
     * What .artifacts/publish.json lists beyond the files that are published anyway. The agent writes that
     * file, so names that lead out of the workspace are dropped here.
     */
    private async readPublishManifest(workspaceDir: string): Promise<string[]> {
        const manifestPath = path.join(workspaceDir, '.artifacts', 'publish.json');
        if (!(await fs.exists(manifestPath))) {
            return [];
        }
        try {
            const manifest: unknown = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
            const include = this.isRecord(manifest) && Array.isArray(manifest.include) ? manifest.include : [];
            const names = new Set<string>();
            for (const entry of include) {
                if (typeof entry !== 'string') continue;
                const name = path.posix.normalize(normalizeArtifactRelativePath(entry));
                if (name === '..' || name.startsWith('../')) {
                    this.log.warn({ path: entry }, 'Ignoring published file outside the workspace');
                    continue;
                }
                if (name === '.' || name.startsWith('.artifacts/')) continue;
                if (name === this.summaryFileName || name === this.reportFileName) continue;
                names.add(name);
            }
            return [...names];
        } catch (error) {
            this.log.warn({ err: error, manifestPath }, 'Failed to parse .artifacts/publish.json manifest');
            return [];
        }
    }

    private resolveRemoteRunnerId(session: SessionState): string | null {
        const binding = resolveRunnerSessionBinding(session);
        return isScopeRunnerBinding(binding) ? binding.runnerId : null;
    }

    /** The files below .artifacts, except the manifest and leftovers of the tools. */
    private async listArtifactsFolder(workspaceDir: string): Promise<string[]> {
        const folder = path.join(workspaceDir, '.artifacts');
        if (!(await fs.exists(folder))) {
            return [];
        }
        const files = await fs.listFiles(folder, {
            skip: (name) => path.posix.basename(name) === 'publish.json',
            unreadable: (error, dir) => this.log.warn({ err: error, dir }, 'Failed to scan .artifacts directory'),
        });
        return files.map((file) => `.artifacts/${file.relativePath}`);
    }

    /**
     * Stage a single file to the session storage directory and create artifact record.
     */
    private async stageArtifact(
        workspaceDir: string,
        name: string,
        stagingDir: string,
    ): Promise<SessionArtifact | null> {
        try {
            const source = fs.pathInside(workspaceDir, name);
            const found = await fs.stat(source);
            if (!found.isFile() || isStagingNoiseArtifactPath(name, { sizeBytes: found.size })) return null;

            // Maintain directory structure in storage
            const staged = fs.pathInside(stagingDir, name);
            await fs.mkdir(path.dirname(staged), { recursive: true });
            await fs.copyFile(source, staged);

            return {
                id: randomUUID(),
                filePath: path.relative(this.storageRoot, staged),
                originalName: name,
                fileType: path.extname(name).slice(1) || 'txt',
                sizeBytes: (await fs.stat(staged)).size,
                createdAt: Date.now(),
            };
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
                this.log.warn({ err, workspaceDir, name }, 'Failed to stage artifact');
            }
            return null;
        }
    }

    private async applyArtifactDerivedState(session: SessionState, artifacts: SessionArtifact[]): Promise<void> {
        const summaryArtifact = this.findArtifact(artifacts, this.summaryFileName);
        const reportArtifact = this.findArtifact(artifacts, this.reportFileName);

        const artifactFlags: Record<string, unknown> = {
            ...(session.flags?.artifacts as Record<string, unknown> | undefined),
        };
        artifactFlags.hasSummary = Boolean(summaryArtifact);
        artifactFlags.hasReport = Boolean(reportArtifact);
        if (summaryArtifact) {
            artifactFlags.summaryPath = summaryArtifact.filePath;
        } else {
            delete artifactFlags.summaryPath;
        }
        if (reportArtifact) {
            artifactFlags.reportPath = reportArtifact.filePath;
        } else {
            delete artifactFlags.reportPath;
        }

        session.flags = session.flags ?? {};
        session.flags.artifacts = artifactFlags;

        if (summaryArtifact) {
            const summaryContent = await this.readArtifactContent(summaryArtifact);
            if (typeof summaryContent === 'string') {
                session.summary = summaryContent;
            }
        } else {
            session.summary = undefined;
        }
    }

    private findArtifact(artifacts: SessionArtifact[], targetName: string): SessionArtifact | undefined {
        return artifacts.find(
            (artifact) => artifact.originalName.toLowerCase() === targetName.toLowerCase(),
        );
    }

    private async readArtifactContent(artifact: SessionArtifact): Promise<string | undefined> {
        if (artifact.filePath.startsWith('s3://') && this.s3) {
            try {
                const parsed = this.parseS3Uri(artifact.filePath);
                if (parsed) {
                    const buffer = await this.s3.client.getObjectBuffer(parsed.key);
                    return this.truncate(buffer.toString('utf-8'), this.config?.trace.artifactMaxChars ?? 20_000);
                }
            } catch (error) {
                this.log.warn({ err: error, path: artifact.filePath }, 'Failed to read artifact content from S3');
            }
            return undefined;
        }

        const localCandidate = artifact.localPath ?? artifact.filePath;
        const absolutePath = path.join(this.storageRoot, localCandidate);
        try {
            const raw = await fs.readFile(absolutePath, 'utf-8');
            return this.truncate(raw, this.config?.trace.artifactMaxChars ?? 20_000);
        } catch (error) {
            this.log.warn({ err: error, path: absolutePath }, 'Failed to read artifact content');
            return undefined;
        }
    }

    private truncate(value: string, limit: number): string {
        if (!Number.isFinite(limit) || limit <= 0) {
            return value;
        }
        return value.length > limit ? `${value.slice(0, limit)}\n\n...[truncated]` : value;
    }

    async getArtifactContent(sessionId: string, targetName: string): Promise<string | null> {
        const session = this.sessionStore.get(sessionId);
        if (!session?.artifacts) {
            return null;
        }
        const artifact = this.findArtifact(session.artifacts, targetName);
        if (!artifact) {
            return null;
        }
        const content = await this.readArtifactContent(artifact);
        return typeof content === 'string' ? content : null;
    }

    getStorageRoot(): string {
        return this.storageRoot;
    }

    private async persistArtifactRecords(sessionId: string, artifacts: SessionArtifact[]): Promise<void> {
        if (!this.artifactRepository) {
            return;
        }
        await this.sessionStore.waitForSessionPersisted(sessionId);
        await this.artifactRepository.deleteBySession(sessionId);
        if (artifacts.length === 0) {
            return;
        }
        await this.artifactRepository.bulkInsert(
            artifacts.map((artifact) => ({
                id: artifact.id,
                sessionId,
                filePath: artifact.filePath,
                originalName: artifact.originalName,
                fileType: artifact.fileType,
                sizeBytes: artifact.sizeBytes,
                createdAt: new Date(artifact.createdAt),
            })),
        );
    }

    private async uploadToS3(sessionId: string, artifacts: SessionArtifact[]): Promise<void> {
        if (!this.s3) return;
        await this.s3.client.ensureBucket();

        // REMOVED Dec 2025: localMirrorPath - debug mirror feature removed
        let failed = false;

        for (const artifact of artifacts) {
            const originalPath = artifact.filePath;
            const absolutePath = path.join(this.storageRoot, originalPath);
            const key = this.s3.client.makeKey(sessionId, artifact.originalName);
            const success = await this.uploadWithRetry(key, absolutePath);
            if (success) {
                artifact.filePath = `s3://${this.s3.bucket}/${key}`;
                artifact.storage = 's3';
                artifact.bucket = this.s3.bucket;
                artifact.localPath = originalPath;

                // REMOVED Dec 2025: debug mirror feature (keepLocalCopy/localMirrorPath)

                // Always clean staging files after S3 upload (staging is internal)
                await fs.rm(absolutePath, { force: true });
            } else {
                failed = true;
                this.log.warn(
                    { sessionId, artifact: artifact.originalName },
                    'Failed to upload artifact to S3 after retries; marking session as failed.',
                );
            }
        }

        // Clean up empty session directory in staging after uploads
        await fs.rmdir(path.join(this.storageRoot, sessionId)).catch(() => undefined);

        if (failed) {
            throw new Error('artifact_upload_failed');
        }
    }

    private async uploadWithRetry(key: string, absolutePath: string, attempts = 3): Promise<boolean> {
        if (!this.s3) return false;
        let backoff = 250;
        for (let i = 1; i <= attempts; i += 1) {
            try {
                await this.s3.client.uploadFileFromPath(key, absolutePath);
                return true;
            } catch (error: unknown) {
                const { retryable } = this.parseS3Error(error);
                if (i === attempts || !retryable) {
                    this.log.warn(
                        { err: error, path: absolutePath, attempt: i, attempts },
                        'Failed to upload artifact to S3; giving up',
                    );
                    return false;
                }
                await new Promise((r) => setTimeout(r, backoff));
                backoff *= 2;
            }
        }
        return false;
    }

    private parseS3Error(error: unknown): { code?: string; retryable: boolean } {
        if (!this.isRecord(error)) {
            return { retryable: false };
        }
        const code =
            typeof error.Code === 'string'
                ? error.Code
                : typeof error.name === 'string'
                    ? error.name
                    : undefined;
        const retryableFlag = error.$retryable;
        const retryable =
            code === 'SlowDownWrite' ||
            code === 'SlowDown' ||
            retryableFlag === true ||
            (this.isRecord(retryableFlag) && retryableFlag.throttling === true);
        return { code, retryable };
    }

    private isRecord(value: unknown): value is Record<string, unknown> {
        return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    private parseS3Uri(uri: string): { bucket: string; key: string } | null {
        if (!uri.startsWith('s3://')) return null;
        const without = uri.replace('s3://', '');
        const parts = without.split('/');
        const bucket = parts.shift();
        if (!bucket) return null;
        return { bucket, key: parts.join('/') };
    }

    // ============================================================================
    // PHASE 4: Durable Artifact Validation
    // ============================================================================

    /**
     * Validate that artifacts exist in S3 before marking task complete.
     * 
     * PROVIDER-ALIGNED: Like Codex/Anthropic, a task is only "done" when
     * the completion artifact exists in durable storage, not just local filesystem.
     * 
     * HARDENING: Distinguishes "not found" from "S3 infra failure".
     * 
     * @returns Object with missing, valid, and s3Error arrays
     */
    async validateS3Artifacts(sessionId: string, artifactNames?: string[]): Promise<{ 
        missing: string[]; 
        valid: string[]; 
        s3Errors: Array<{ name: string; error: Error }>;
    }> {
        const session = this.sessionStore.get(sessionId);
        if (!session?.artifacts || !this.s3) {
            return { missing: artifactNames ?? [], valid: [], s3Errors: [] };
        }

        const toValidate = artifactNames
            ? session.artifacts.filter(a => artifactNames.includes(a.originalName))
            : session.artifacts.filter(a => a.storage === 's3');

        const missing: string[] = [];
        const valid: string[] = [];
        const s3Errors: Array<{ name: string; error: Error }> = [];

        for (const artifact of toValidate) {
            if (!artifact.filePath.startsWith('s3://')) {
                missing.push(artifact.originalName);
                continue;
            }

            const parsed = this.parseS3Uri(artifact.filePath);
            if (!parsed) {
                missing.push(artifact.originalName);
                continue;
            }

            const result = await this.s3.client.objectExistsWithReason(parsed.key);
            
            if (result.exists) {
                valid.push(artifact.originalName);
            } else if (result.reason === 'not_found') {
                missing.push(artifact.originalName);
            } else {
                // S3 infra error - should be retriable
                s3Errors.push({ name: artifact.originalName, error: result.error });
                this.log.warn(
                    { err: result.error, artifact: artifact.originalName, sessionId },
                    '[ArtifactService] S3 infra error during validation (retriable)'
                );
            }
        }

        if (missing.length > 0) {
            this.log.warn(
                { sessionId, missing, valid },
                '[ArtifactService] Some artifacts missing from S3'
            );
        }

        return { missing, valid, s3Errors };
    }

    /**
     * Validate that report.md exists in S3 before marking automated task complete.
     * 
     * @returns true if report.md exists in S3, false otherwise
     * @deprecated Use ensureReportForCompletion for proper error handling
     */
    async validateReportForCompletion(sessionId: string): Promise<boolean> {
        try {
            await this.ensureReportForCompletion(sessionId);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Ensure report.md exists in S3 before marking automated task complete.
     * Throws CompletionBlockedError with proper retryable flag on failure.
     * 
     * COMPLETION CONTRACT: Automated tasks MUST call this before marking "done".
     * 
     * @throws CompletionBlockedError if report.md is missing or S3 is unavailable
     */
    async ensureReportForCompletion(sessionId: string): Promise<void> {
        const { missing, s3Errors } = await this.validateS3Artifacts(sessionId, [this.reportFileName]);
        
        // S3 infra error = retryable
        const reportS3Error = s3Errors.find(e => e.name === this.reportFileName);
        if (reportS3Error) {
            this.log.warn(
                { sessionId, err: reportS3Error.error },
                '[ArtifactService] COMPLETION BLOCKED: S3 unavailable (retryable)'
            );
            throw new CompletionBlockedError({
                reason: 's3_unavailable',
                sessionId,
                artifactName: this.reportFileName,
                message: 'S3 unavailable during completion validation - retry later',
            });
        }
        
        // Genuinely missing = NOT retryable
        if (missing.includes(this.reportFileName)) {
            this.log.warn(
                { sessionId },
                '[ArtifactService] COMPLETION BLOCKED: report.md not found in S3'
            );
            throw new CompletionBlockedError({
                reason: 'report_missing_in_s3',
                sessionId,
                artifactName: this.reportFileName,
                message: 'report.md not found in S3 - cannot complete task',
            });
        }

        this.log.info(
            { sessionId },
            '[ArtifactService] COMPLETION VALIDATED: report.md exists in S3'
        );
    }

    private async ensureSyntheticSummary(session: SessionState, artifacts: SessionArtifact[]): Promise<void> {
        const hasSummary = artifacts.some((a) => a.originalName.toLowerCase() === this.summaryFileName);
        if (!hasSummary && session.summary) {
            const summaryPath = path.join(this.storageRoot, session.id, this.summaryFileName);
            await fs.mkdir(path.dirname(summaryPath), { recursive: true });
            await fs.writeFile(summaryPath, session.summary);
            artifacts.push({
                id: `${session.id}-summary`,
                filePath: path.relative(this.storageRoot, summaryPath),
                originalName: this.summaryFileName,
                fileType: 'md',
                sizeBytes: Buffer.byteLength(session.summary, 'utf-8'),
                createdAt: Date.now(),
                storage: this.s3 ? 's3' : 'local',
                bucket: this.s3?.bucket,
            });
        }
    }
}
