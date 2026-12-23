import { describe, expect, it } from 'vitest';
import { planTurnComplete } from './events';

describe('chat store server events', () => {
  it('does not clear the plan on turn completion', () => {
    expect(planTurnComplete()).toEqual([]);
  });
});
