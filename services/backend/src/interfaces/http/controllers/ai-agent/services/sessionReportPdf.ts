import path from 'node:path';
import type { SessionArtifact } from '@/domains/agent-brain/domain/types';
import { UNNAMED_ORGANIZATION } from '@/domains/security-ops/organization/OrganizationService';
import type { ReportRun } from '@/domains/security-ops/runs/findReportRun';
import { toAppError } from '@/shared/errors';
import { logger } from '@/shared/logger';
import type { ReportCover, ReportImage } from '@/shared/pdf';

const log = logger.child({ scope: 'sessionReportPdf' });

const shortened = (text: string | null | undefined): string | undefined => {
  const words = text?.trim();
  if (!words) return undefined;
  return words.length > 80 ? `${words.slice(0, 79).trimEnd()}…` : words;
};

export const reportCover = ({ sessionId, sessionTitle, run, organizationName, writtenAt }: {
  sessionId: string;
  sessionTitle?: string | null;
  run?: ReportRun;
  organizationName?: string;
  writtenAt: Date;
}): ReportCover => {
  const issuer = run?.organizationName ?? organizationName;
  const title = run?.title ?? sessionTitle ?? run?.scopeName ?? shortened(run?.goal) ?? 'Security assessment';
  const subject = run?.scopeName ?? shortened(run?.goal);
  return {
    title,
    ...(subject && subject !== title ? { subject } : {}),
    ...(issuer && issuer !== UNNAMED_ORGANIZATION ? { issuer } : {}),
    classification: 'CONFIDENTIAL',
    reference: sessionId.slice(0, 8).toUpperCase(),
    date: writtenAt,
  };
};

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const artifactPath = ({ originalName, filePath }: SessionArtifact): string =>
  (originalName || filePath || '').replace(/\\/gu, '/');

/** The browser screenshots of a session, embedded, so that a report needs nothing from outside of it. */
export const reportImages = async (
  sessionId: string,
  artifacts: SessionArtifact[],
  read: (artifact: SessionArtifact) => Promise<Buffer>,
): Promise<ReportImage[]> => {
  const images: ReportImage[] = [];
  for (const artifact of artifacts) {
    const name = artifactPath(artifact);
    const type = IMAGE_TYPES[path.posix.extname(name).toLowerCase()];
    if (!type || !/(?:^|\/)\.artifacts\/browser\/screenshots\//iu.test(name)) continue;
    try {
      const content = artifact.sizeBytes > IMAGE_MAX_BYTES ? undefined : await read(artifact);
      if (!content || content.length > IMAGE_MAX_BYTES) {
        log.warn({ sessionId, artifactId: artifact.id }, 'A screenshot is too large for the PDF report');
        continue;
      }
      images.push({
        sourcePaths: [
          `artifact:${artifact.id}`,
          artifact.originalName,
          artifact.filePath,
          name.replace(/^sessions\/[^/]+\//u, ''),
        ].filter(Boolean),
        dataUrl: `data:${type};base64,${content.toString('base64')}`,
      });
    } catch (error) {
      log.warn({ err: toAppError(error), sessionId, artifactId: artifact.id }, 'A screenshot is missing from the PDF report');
    }
  }
  return images;
};
