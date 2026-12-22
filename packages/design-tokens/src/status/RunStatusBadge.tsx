import { StatusPill, type StatusTone } from '../StatusPill';

// Said here again because the kit imports nothing from the app. If the two differ, the pages that
// draw this badge do not compile.
type RunPauseReason = 'manual' | 'awaiting_user' | 'approval' | 'credits' | 'system';
type RunInteractionType = 'none' | 'plan_approval';

interface RunStatusInfo {
  tone: StatusTone;
  label: string;
}

// Run status → the shared pill's tone. Running is live (signal), completed is a
// win (success), failed is a problem (destructive); attention pauses are warning
// and quiet states (queued / cancelled / recoverable pause) are neutral.
const BASE_STATUS: Record<string, RunStatusInfo> = {
  queued: { tone: 'neutral', label: 'Queued' },
  running: { tone: 'signal', label: 'Running' },
  completed: { tone: 'success', label: 'Completed' },
  failed: { tone: 'destructive', label: 'Failed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
  canceled: { tone: 'neutral', label: 'Cancelled' },
};

// Some answers of the server give the status as it is stored, which says itself what a pause is about.
const STORED_PAUSES: Record<string, RunPauseReason> = {
  user_paused: 'manual',
  awaiting_user: 'awaiting_user',
  awaiting_approval: 'approval',
  credits_exhausted: 'credits',
  system_paused: 'system',
};

function pausedInfo(
  pauseReason?: RunPauseReason | null,
  interactionType?: RunInteractionType | null,
): RunStatusInfo {
  if (interactionType === 'plan_approval') return { tone: 'warning', label: 'Plan to approve' };
  if (pauseReason === 'approval') return { tone: 'warning', label: 'Waiting for approval' };
  if (pauseReason === 'awaiting_user') return { tone: 'warning', label: 'Waiting for you' };
  if (pauseReason === 'credits') return { tone: 'warning', label: 'Model credit used up' };
  if (pauseReason === 'system') return { tone: 'neutral', label: 'Paused, can resume' };
  return { tone: 'neutral', label: 'Paused' };
}

function getRunStatusInfo(
  status: string | null | undefined,
  pauseReason?: RunPauseReason | null,
  interactionType?: RunInteractionType | null,
): RunStatusInfo {
  const normalized = (status ?? '').toLowerCase();
  if (normalized === 'paused') return pausedInfo(pauseReason, interactionType);
  if (STORED_PAUSES[normalized]) return pausedInfo(STORED_PAUSES[normalized], interactionType);
  return (
    BASE_STATUS[normalized] ?? {
      tone: 'neutral',
      label: normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Unknown',
    }
  );
}

export function RunStatusBadge({
  status,
  pauseReason,
  interactionType,
}: {
  status: string | null | undefined;
  pauseReason?: RunPauseReason | null;
  interactionType?: RunInteractionType | null;
}) {
  const info = getRunStatusInfo(status, pauseReason, interactionType);
  return (
    <StatusPill tone={info.tone}>{info.label}</StatusPill>
  );
}
