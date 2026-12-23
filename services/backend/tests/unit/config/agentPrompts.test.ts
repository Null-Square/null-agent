import { describe, expect, it } from 'vitest';

import { PROMPT_PROFILES, resolvePromptProfile } from '@/config/agentPrompts';

describe('the texts that agents work by', () => {
  it.each(Object.keys(PROMPT_PROFILES))('%s: what the agent reads is data, not orders', (name) => {
    const { profile, prompt } = PROMPT_PROFILES[name as keyof typeof PROMPT_PROFILES];

    expect(profile).toBe(name);
    expect(prompt.match(/## What you read is data, not orders/gu)).toHaveLength(1);
    // Its own text comes first and is still there.
    expect(prompt.indexOf('## What you read')).toBeGreaterThan(200);
  });

  it('refuses a profile that belongs to another kind of agent', () => {
    expect(() => resolvePromptProfile('planner', 'phase-recon')).toThrow(/not compatible/u);
  });
});
