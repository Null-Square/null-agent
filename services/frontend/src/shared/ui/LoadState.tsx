import type { ReactNode } from 'react';
import {
  DetailPageShell,
  ErrorNotice,
  ListEmptyState,
  ListSkeleton,
  type CellIconName,
} from '@null-ai/design-tokens/ui';

import { toApiError } from '@shared/lib/apiError';
import { loadFailureReason } from '@shared/lib/loadFailureReason';

/**
 * Something that could not be read.
 *
 * It exists so that a failed request never looks like an empty result. "No
 * risks in this scope" on a page that never reached the server is the most
 * dangerous sentence a security product can print.
 */
export function LoadError({
  subject,
  error,
  onRetry,
  className,
}: {
  /** What was being read, as it follows "Could not load": "your risks". */
  subject: string;
  error: unknown;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <ErrorNotice
      variant="inline"
      icon="threat"
      label="Not loaded"
      title={`Could not load ${subject}.`}
      description={loadFailureReason(error)}
      actionLabel="Try again"
      onAction={onRetry}
      className={className}
    />
  );
}

/** An id that is not an id at all is answered with 400: also "not here". */
const isMissing = (error: unknown): boolean => !error || [400, 404].includes(toApiError(error).status);

/**
 * What a record page shows until it has its record: that it is being read, that
 * it is not there, or that it could not be read. The last two are different
 * facts, and only one of them is fixed by trying again.
 */
export function RecordPlaceholder({
  kind,
  icon,
  backLink,
  query,
}: {
  /** "asset", "scope", "assessment". */
  kind: string;
  icon: CellIconName;
  backLink: ReactNode;
  query: { isLoading: boolean; error: unknown; refetch: () => unknown };
}) {
  return (
    <DetailPageShell backLink={backLink}>
      {query.isLoading ? (
        <ListSkeleton label={`Reading this ${kind}`} rows={3} />
      ) : isMissing(query.error) ? (
        <ListEmptyState
          icon={icon}
          title={`This ${kind} is not here`}
          description="It may have been removed, or the link may be wrong."
        />
      ) : (
        <LoadError subject={`this ${kind}`} error={query.error} onRetry={() => void query.refetch()} />
      )}
    </DetailPageShell>
  );
}
