import { describe, expect, it } from 'vitest';
import { usageRecordedFromServer } from '../events';
import { configReducer, initialConfigState, type ConfigAction } from './configSlice';

describe('configReducer', () => {
  it('keeps what is known of the usage when an event tells only a part of it', () => {
    const known = configReducer(initialConfigState, {
      type: 'config/setUsage',
      payload: { tokensUsed: 34_000, contextWindow: 100_000, contextRemaining: 66_000 },
    });

    const [action] = usageRecordedFromServer({ promptTokens: 10, contextWindow: null, contextRemaining: 60_000 });

    expect(configReducer(known, action as ConfigAction).value.usage)
      .toEqual({ tokensUsed: 34_000, contextWindow: 100_000, contextRemaining: 60_000 });
  });
});
