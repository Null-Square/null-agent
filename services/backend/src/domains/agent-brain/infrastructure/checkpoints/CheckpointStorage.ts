import * as path from 'path';
import * as fs from '@/shared/fs/workspaceFs';
import type { SessionState } from '../../domain/types';

export class CheckpointStorage {
    async ensureCheckpointRoot(session: SessionState): Promise<string> {
        const workspaceDir = session.workspaceDir;
        const baseDir = path.join(path.dirname(workspaceDir), 'ns-checkpoints', session.id);
        await fs.mkdir(baseDir, { recursive: true });
        return baseDir;
    }

    async createCheckpointDir(checkpointsDir: string, checkpointId: string): Promise<string> {
        const checkpointDir = path.join(checkpointsDir, checkpointId);
        await fs.rm(checkpointDir, { recursive: true, force: true });
        await fs.mkdir(checkpointDir, { recursive: true });
        return checkpointDir;
    }

    async copyWorkspaceToCheckpoint(workspaceDir: string, checkpointDir: string): Promise<void> {
        await fs.cp(workspaceDir, checkpointDir);
    }

    async restoreCheckpointToWorkspace(checkpointDir: string, workspaceDir: string): Promise<void> {
        await this.clearWorkspace(workspaceDir);
        await fs.cp(checkpointDir, workspaceDir);
    }

    async exists(target: string): Promise<boolean> {
        return fs.exists(target);
    }

    async computeDirectoryStats(root: string): Promise<{ filesCount: number; sizeBytes: number }> {
        const files = await fs.listFiles(root);
        return {
            filesCount: files.length,
            sizeBytes: files.reduce((total, file) => total + file.size, 0),
        };
    }

    private async clearWorkspace(workspaceDir: string): Promise<void> {
        for (const entry of await fs.readdir(workspaceDir)) {
            await fs.rm(path.join(workspaceDir, entry), { recursive: true, force: true });
        }
    }
}
