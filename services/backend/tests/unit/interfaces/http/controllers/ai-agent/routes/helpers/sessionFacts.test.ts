import { describe, expect, it } from 'vitest';
import { sessionUsage, sessionUsageHistory } from '@/interfaces/http/controllers/ai-agent/routes/helpers/sessionFacts';

const TOTALS = { promptTokens: 9_000, completionTokens: 700, totalTokens: 9_700 };
const history = (...entries: Array<Record<string, unknown>>) => ({ token_usage_history: { entries } });

describe('sessionUsage', () => {
  it('counts what the last turn read from the cache as memory in use', () => {
    const usage = sessionUsage({
      usage: TOTALS,
      flags: history({ promptTokens: 500 }, { promptTokens: 20, cachedPromptTokens: 70_000, cacheWriteTokens: 4_980 }),
      modelContextWindow: 100_000,
    });

    expect(usage).toEqual({ ...TOTALS, contextWindow: 100_000, lastTurnInputTokens: 75_000, contextRemaining: 25_000 });
  });

  it('never shows more in use than there is', () => {
    expect(sessionUsage({ usage: TOTALS, flags: history({ promptTokens: 12_000 }), modelContextWindow: 8_000 }))
      .toMatchObject({ contextRemaining: 0 });
  });

  it('does not take the sum of all turns for the last one', () => {
    expect(sessionUsage({ usage: TOTALS, modelContextWindow: 100_000 }))
      .toMatchObject({ lastTurnInputTokens: undefined, contextRemaining: null });
  });

  it('finds the numbers of a session that is only stored, and says nothing when there are none', () => {
    expect(sessionUsage({ flags: { token_usage_totals: TOTALS, ...history({ promptTokens: 40 }) } }))
      .toMatchObject({ ...TOTALS, lastTurnInputTokens: 40, contextWindow: null });
    expect(sessionUsage({ flags: {} })).toBeNull();
    expect(sessionUsage(null)).toBeNull();
  });
});

describe('sessionUsageHistory', () => {
  it('reads both ways in which it was ever stored', () => {
    const turn = { turn: 1, promptTokens: 1, completionTokens: 1, totalTokens: 2 };
    expect(sessionUsageHistory({ token_usage_history: [turn] })).toEqual([turn]);
    expect(sessionUsageHistory(history(turn))).toEqual([turn]);
    expect(sessionUsageHistory({ token_usage_history: 'broken' })).toEqual([]);
    expect(sessionUsageHistory(undefined)).toEqual([]);
  });
});
