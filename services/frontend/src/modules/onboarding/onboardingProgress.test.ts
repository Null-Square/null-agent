import { describe, expect, it } from 'vitest';
import {
  AUTHORIZE_STEP,
  EMPTY_FORM,
  MODEL_STEP,
  ORGANIZATION_CHECKPOINT,
  ORGANIZATION_STEP,
  WEBSITE_CHECKPOINT,
  WEBSITE_STEP,
  getOnboardingResumeStep,
  getStepAfterModel,
  readProgress,
  readWebsite,
} from './onboardingProgress';
import type { OnboardingProgress } from './types';

const saved = (overrides: Partial<OnboardingProgress> = {}): OnboardingProgress => ({
  version: 1,
  lastCompletedStep: WEBSITE_CHECKPOINT,
  formData: { orgName: 'Acme', targetValue: 'example.com', domainVerificationMethod: 'http_well_known' },
  scopeId: 'scope-1',
  targetId: 'target-1',
  updatedAt: '2026-07-26T00:00:00.000Z',
  ...overrides,
});

describe('where setup opens', () => {
  it('opens on the model for a new setup, or while no model is connected', () => {
    expect(getOnboardingResumeStep(0, true)).toBe(MODEL_STEP);
    expect(getOnboardingResumeStep(0, false)).toBe(MODEL_STEP);
    expect(getOnboardingResumeStep(ORGANIZATION_CHECKPOINT, false)).toBe(MODEL_STEP);
    expect(getOnboardingResumeStep(WEBSITE_CHECKPOINT, false)).toBe(MODEL_STEP);
  });

  it('goes on at the website once the organization is saved', () => {
    expect(getOnboardingResumeStep(ORGANIZATION_CHECKPOINT, true)).toBe(WEBSITE_STEP);
  });

  /* Whoever left to publish a DNS record comes back for the record, not for the
     statement after it. */
  it('comes back to a website that was already entered', () => {
    expect(getOnboardingResumeStep(WEBSITE_CHECKPOINT, true)).toBe(WEBSITE_STEP);
    expect(getOnboardingResumeStep(WEBSITE_CHECKPOINT, true)).not.toBe(AUTHORIZE_STEP);
  });

  it('asks for the organization after the model when there is none', () => {
    expect(getStepAfterModel(0)).toBe(ORGANIZATION_STEP);
  });
});

describe('readProgress', () => {
  it('returns what was saved', () => {
    expect(readProgress(saved())).toEqual(saved());
  });

  it('starts over when there is nothing to go on', () => {
    expect(readProgress(undefined)).toBeNull();
    expect(readProgress('2')).toBeNull();
    expect(readProgress({ version: 1, lastCompletedStep: 2 })).toBeNull();
  });

  it('does not count an organization without a name', () => {
    const progress = readProgress(saved({ formData: { ...EMPTY_FORM, targetValue: 'example.com' } }));
    expect(progress).toMatchObject({ lastCompletedStep: 0, scopeId: null, targetId: null });
  });

  it('does not count a website that is not a target of a scope', () => {
    for (const broken of [
      saved({ targetId: null }),
      saved({ scopeId: null }),
      saved({ formData: { ...saved().formData, targetValue: '' } }),
    ]) {
      expect(readProgress(broken)).toMatchObject({
        lastCompletedStep: ORGANIZATION_CHECKPOINT,
        scopeId: null,
        targetId: null,
      });
    }
  });

  it('reads progress saved by an earlier version, and drops what no longer exists', () => {
    const { formData } = saved();
    const progress = readProgress({
      ...saved({ lastCompletedStep: 9 }),
      targetSnapshot: 'domain:example.com:dns_txt',
      formData: { ...formData, scopeName: 'Production', isTargetVerified: true, domainVerificationMethod: 'manual' },
    });
    expect(progress).toEqual(saved({ formData: { ...formData, domainVerificationMethod: 'dns_txt' } }));
  });
});

describe('readWebsite', () => {
  it.each([
    ['example.com', 'example.com'],
    ['https://Example.COM/login?from=setup', 'example.com'],
    ['www.example.com', 'example.com'],
    ['shop.example.co.uk:8443', 'shop.example.co.uk'],
  ])('reads %s as %s', (typed, website) => {
    expect(readWebsite(typed)).toEqual({ website, problem: null });
  });

  it('says nothing while there is too little to judge', () => {
    expect(readWebsite('')).toEqual({ website: null, problem: null });
    expect(readWebsite('exa')).toEqual({ website: null, problem: null });
  });

  it('says what a website looks like when it is not one', () => {
    expect(readWebsite('not a website')).toMatchObject({ website: null, problem: expect.stringMatching(/example\.com/) });
  });

  it.each(['203.0.113.7', '10.0.0.0/8', 'http://192.168.1.10/admin'])('asks for a website first instead of %s', (typed) => {
    expect(readWebsite(typed)).toMatchObject({ website: null, problem: expect.stringMatching(/start with a website/i) });
  });
});
