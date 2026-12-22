/** Frontend styling for the backend-owned session execution projection. */

export {
  type DesiredSessionExecution,
  type SessionExecutionCondition,
  type SessionInteractionType,
  type SessionPauseReason,
  type SessionStatus,
} from '@null-ai/contracts';
import {
  canAcceptSessionInput,
  deriveStatus,
  resolveSessionActions,
  resolveSessionPresentation,
  type SessionActionAvailability,
  type SessionPresentationInput,
} from '@null-ai/contracts';

export { deriveStatus };

export type SessionActions = SessionActionAvailability;

export interface EffectiveSessionRuntimeInput extends SessionPresentationInput {
  /** Legacy fields are accepted but never override the canonical pair. */
  isProcessing?: boolean | null;
  isTerminal?: boolean;
}

export interface EffectiveSessionRuntime {
  desiredExecution: 'running' | 'stopped';
  condition:
    | 'executing'
    | 'waiting_approval'
    | 'waiting_credits'
    | 'waiting_runner'
    | 'waiting_prerequisite'
    | 'recovering'
    | 'completed'
    | 'idle';
  conditionReason: string | null;
  status: string;
  pauseReason: import('@null-ai/contracts').SessionPauseReason | null;
  interactionType: 'none';
  blockedReason: string | null;
  isActivelyProcessing: boolean;
}

export function resolveEffectiveSessionRuntime(
  input: EffectiveSessionRuntimeInput,
): EffectiveSessionRuntime {
  const presentation = resolveSessionPresentation(input);
  return {
    desiredExecution: presentation.desiredExecution,
    condition: presentation.condition,
    conditionReason: presentation.conditionReason,
    status: presentation.status,
    pauseReason: presentation.pauseReason,
    interactionType: 'none',
    blockedReason: presentation.blockedReason,
    isActivelyProcessing: presentation.condition === 'executing',
  };
}

export function getStatusActions(input: SessionPresentationInput = {}): SessionActions {
  return resolveSessionActions(input);
}

export const getSessionActions = getStatusActions;

export function isSessionBusy(input?: SessionPresentationInput): boolean {
  return resolveSessionPresentation(input).condition === 'executing';
}

export function isSessionPaused(input?: SessionPresentationInput): boolean {
  return resolveSessionPresentation(input).desiredExecution === 'stopped';
}

export function canAcceptInput(input: SessionPresentationInput = {}): boolean {
  return canAcceptSessionInput(input);
}

export function isSessionComplete(input: SessionPresentationInput = {}): boolean {
  return resolveSessionPresentation(input).condition === 'completed';
}
