import type { SessionState } from '@/domains/agent-brain/domain/types';
import type { SessionUsageDTO, UsageHistoryEntryDTO } from '@/shared/types/dtos';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export const getStringProp = (record: Record<string, unknown> | undefined, key: string): string | undefined => {
  const prop = record?.[key];
  return typeof prop === 'string' ? prop : undefined;
};

/** What a session keeps about the assessment it works for: as held in memory, and as stored. */
export const getSecurityOpsRecord = (
  liveSession: SessionState | undefined,
  metadata: unknown,
): { liveSecurityOps?: Record<string, unknown>; metadataSecurityOps?: Record<string, unknown> } => {
  const metadataFlags = isRecord(metadata) && isRecord(metadata.flags) ? metadata.flags : undefined;
  return {
    liveSecurityOps: isRecord(liveSession?.flags?.securityops) ? liveSession.flags.securityops : undefined,
    metadataSecurityOps: isRecord(metadataFlags?.securityops) ? metadataFlags.securityops : undefined,
  };
};

/** The scope a session works in, and the assessment it works for. A chat with the assistant has no assessment. */
export const sessionOrigin = (
  liveSession: SessionState | undefined,
  row?: { scopeId?: string | null; metadata?: unknown } | null,
): { scopeId: string | null; runId: string | null } => {
  const { liveSecurityOps, metadataSecurityOps } = getSecurityOpsRecord(liveSession, row?.metadata);
  return {
    scopeId:
      getStringProp(liveSecurityOps, 'scopeId') ??
      getStringProp(metadataSecurityOps, 'scopeId') ??
      liveSession?.scopeId ??
      row?.scopeId ??
      null,
    runId: getStringProp(liveSecurityOps, 'runId') ?? getStringProp(metadataSecurityOps, 'runId') ?? null,
  };
};

/** Why a session stands still, with the sentence for the reader. */
export const getBlockedMeta = (metadata: unknown, liveSession?: SessionState): Record<string, unknown> | null => {
  if (isRecord(liveSession?.blockedMeta)) return liveSession.blockedMeta;
  return isRecord(metadata) && isRecord(metadata.blockedMeta) ? metadata.blockedMeta : null;
};

/** What each turn of the model read and wrote, oldest first. */
export const sessionUsageHistory = (flags: Record<string, unknown> | undefined): UsageHistoryEntryDTO[] => {
  const history = flags?.token_usage_history;
  const entries = isRecord(history) ? history.entries : history;
  return Array.isArray(entries) ? entries : [];
};

/** What the model read and wrote for a session in all, and how much of its memory the last turn filled. */
export const sessionUsage = (
  session: { usage?: unknown; flags?: Record<string, unknown>; modelContextWindow?: number } | null | undefined,
): SessionUsageDTO | null => {
  const usage = (session?.usage ?? session?.flags?.token_usage_totals) as SessionUsageDTO | undefined;
  if (!usage) return null;
  const last = sessionUsageHistory(session?.flags).at(-1) as Record<string, unknown> | undefined;
  // In a long conversation most of the input comes from the provider's cache. It takes up memory all the same.
  const lastTurnInputTokens = last && [last.promptTokens, last.cachedPromptTokens, last.cacheWriteTokens]
    .reduce<number>((sum, tokens) => sum + (typeof tokens === 'number' ? tokens : 0), 0);
  const contextWindow = session?.modelContextWindow ?? usage.contextWindow ?? null;
  return {
    ...usage,
    contextWindow,
    lastTurnInputTokens,
    contextRemaining:
      contextWindow !== null && lastTurnInputTokens !== undefined ? Math.max(contextWindow - lastTurnInputTokens, 0) : null,
  };
};
