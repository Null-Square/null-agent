import { describe, expect, it } from 'vitest';
import {
  canAcceptSessionInput,
  resolveSessionActions,
  resolveSessionPresentation,
} from './presentation.js';

describe('canonical session presentation', () => {
  it('gives durable stopped intent precedence over observed work', () => {
    expect(resolveSessionPresentation({
      desiredExecution: 'stopped',
      condition: 'recovering',
    })).toMatchObject({
      kind: 'stopped',
      label: 'Stopped',
      desiredExecution: 'stopped',
      condition: 'recovering',
    });
    expect(resolveSessionActions({
      desiredExecution: 'stopped',
      condition: 'recovering',
    })).toEqual({ showStop: false, showStart: true });
  });

  it.each([
    ['executing', 'running', 'Running'],
    ['recovering', 'recovering', 'Recovering'],
    ['waiting_approval', 'waiting_approval', 'Waiting for approval'],
    ['waiting_credits', 'waiting_credits', 'Waiting for model credit'],
    ['waiting_runner', 'waiting_runner', 'Waiting for the runner'],
    ['waiting_prerequisite', 'waiting_prerequisite', 'Waiting'],
    ['completed', 'completed', 'Completed'],
    ['idle', 'idle', 'Idle'],
  ] as const)('maps %s to %s', (condition, kind, label) => {
    expect(resolveSessionPresentation({
      desiredExecution: 'running',
      condition,
    })).toMatchObject({ kind, label });
  });

  it('derives Stop/Start/Upgrade from the canonical pair only', () => {
    expect(resolveSessionActions({
      desiredExecution: 'running',
      condition: 'recovering',
    })).toEqual({ showStop: true, showStart: false });
    expect(resolveSessionActions({
      desiredExecution: 'running',
      condition: 'waiting_credits',
    })).toEqual({ showStop: true, showStart: false });
    expect(resolveSessionActions({
      desiredExecution: 'running',
      condition: 'completed',
    })).toEqual({ showStop: false, showStart: true });
  });

  it('labels provider quota as an existing prerequisite rather than a new lifecycle state', () => {
    expect(resolveSessionPresentation({
      desiredExecution: 'running',
      condition: 'waiting_prerequisite',
      conditionReason: 'provider_quota_exhausted',
    })).toMatchObject({
      kind: 'waiting_prerequisite',
      label: 'Waiting for the usage limit of the model',
    });
  });

  it.each(['blockedReason', 'conditionReason'] as const)('offers to go on, and takes a message, when only a person can help (%s)', (field) => {
    const state = { desiredExecution: 'running', condition: 'waiting_prerequisite', [field]: 'awaiting_user' } as const;
    expect(resolveSessionPresentation(state)).toMatchObject({
      kind: 'waiting_prerequisite',
      label: 'Waiting for you',
      needsUser: true,
    });
    expect(resolveSessionActions(state)).toEqual({ showStop: false, showStart: true });
    expect(canAcceptSessionInput(state)).toBe(true);

    const waitsForSomethingElse = { ...state, [field]: null };
    expect(resolveSessionPresentation(waitsForSomethingElse)).toMatchObject({ label: 'Waiting', needsUser: false });
    expect(resolveSessionActions(waitsForSomethingElse)).toEqual({ showStop: true, showStart: false });
    expect(canAcceptSessionInput(waitsForSomethingElse)).toBe(false);
  });

  it('allows input only when stopped, idle, or completed', () => {
    expect(canAcceptSessionInput({ desiredExecution: 'stopped', condition: 'recovering' })).toBe(true);
    expect(canAcceptSessionInput({ desiredExecution: 'running', condition: 'idle' })).toBe(true);
    expect(canAcceptSessionInput({ desiredExecution: 'running', condition: 'completed' })).toBe(true);
    expect(canAcceptSessionInput({ desiredExecution: 'running', condition: 'executing' })).toBe(false);
    expect(canAcceptSessionInput({ desiredExecution: 'running', condition: 'waiting_credits' })).toBe(false);
  });

  it('does not surface legacy failed/error/cancelled as session terminal states', () => {
    expect(resolveSessionPresentation({ status: 'failed' }).kind).toBe('idle');
    expect(resolveSessionPresentation({ status: 'error' }).kind).toBe('idle');
    expect(resolveSessionPresentation({
      status: 'paused',
      blockedReason: 'aborted_by_user',
    }).kind).toBe('stopped');
  });

  it('preserves safe recovery detail for legacy system-pause compatibility', () => {
    expect(resolveSessionPresentation({
      status: 'paused',
      pauseReason: 'system',
      blockedReason: 'system_paused',
      blockedMetaCode: 'closeout_pending',
    })).toMatchObject({
      kind: 'recovering',
      systemPauseCauseCode: 'closeout_pending',
      systemPauseCauseLabel: 'The report is still being finished.',
    });
  });
});
