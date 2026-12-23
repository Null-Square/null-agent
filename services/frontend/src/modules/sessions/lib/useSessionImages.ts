import { useCallback } from 'react';
import { resolveReportImageArtifact } from '@shared/lib/reportImages';
import type { SessionArtifact } from '@/types/chat';
import { downloadArtifactBlob } from '../api/artifacts';

const NO_FILES: SessionArtifact[] = [];

/** Finds the screenshots of a session behind the paths that its texts use for them. */
export function useSessionImages(sessionId: string | null | undefined, artifacts: SessionArtifact[] = NO_FILES) {
  return useCallback(
    (src: string) => {
      const artifact = sessionId ? resolveReportImageArtifact(src, artifacts) : null;
      return artifact && sessionId ? () => downloadArtifactBlob(sessionId, artifact.id) : null;
    },
    [artifacts, sessionId],
  );
}
