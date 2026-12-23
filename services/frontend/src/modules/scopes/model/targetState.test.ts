import { describe, expect, it } from 'vitest';

import type { ScopeTarget } from '@/modules/security-ops/types';
import { targetName, targetStateOf, testingStopsOn } from './targetState';

const target = (overrides: Partial<ScopeTarget> = {}): ScopeTarget => ({
  id: 'target-1',
  scopeId: 'scope-1',
  type: 'domain',
  value: 'example.com',
  verified: false,
  verificationMethod: 'dns_txt',
  verificationToken: 'token',
  verifiedAt: null,
  proofDomain: null,
  proofCheckedAt: null,
  proofMissingSince: null,
  createdAt: '2026-08-01T00:00:00.000Z',
  ...overrides,
} as ScopeTarget);

const verified = (overrides: Partial<ScopeTarget> = {}): ScopeTarget =>
  target({ verified: true, verifiedAt: '2026-08-01T00:00:00.000Z', ...overrides });

describe('targetName', () => {
  it('writes one address without the range it is stored as', () => {
    expect(targetName({ value: '203.0.113.7/32' })).toBe('203.0.113.7');
    expect(targetName({ value: '10.0.0.0/8' })).toBe('10.0.0.0/8');
    expect(targetName({ value: 'example.com' })).toBe('example.com');
  });
});

describe('targetStateOf', () => {
  it('asks for a DNS record for a domain, and for a file on an address', () => {
    expect(targetStateOf(target())).toMatchObject({
      label: 'Not verified',
      detail: 'Not tested until you verify it',
      next: { label: 'Verify', method: 'dns_txt' },
    });
    expect(targetStateOf(target({ type: 'cidr', value: '203.0.113.7/32' })).next).toEqual({
      label: 'Verify',
      method: 'http_well_known',
    });
  });

  it('offers the domain above as the other way to verify a subdomain', () => {
    const others = [target(), target({ value: 'other.com' })];
    expect(targetStateOf(target({ value: 'api.example.com' }), others).detail).toBe(
      'Or verify example.com by DNS, which covers it',
    );
  });

  it('offers no proof for a public range, and says what to add instead', () => {
    const state = targetStateOf(target({ type: 'cidr', value: '203.0.113.0/24' }));
    expect(state).toMatchObject({ label: 'Cannot be verified', next: null });
    expect(state.detail).toMatch(/one by one/);
  });

  it('says what opens the way to a private network', () => {
    const state = targetStateOf(target({ type: 'cidr', value: '10.20.0.0/24' }));
    expect(state).toMatchObject({ label: 'Not reachable', next: null });
    expect(state.detail).toMatch(/NULL_AI_PRIVATE_NETWORKS/);
  });

  it('says what each proof covers', () => {
    const covers = (overrides: Partial<ScopeTarget>) => targetStateOf(verified(overrides)).detail;

    expect(covers({})).toBe('With every subdomain');
    expect(covers({ verificationMethod: 'http_well_known' })).toBe('This host only, not its subdomains');
    expect(covers({ value: 'api.example.com', proofDomain: 'example.com' })).toBe('Through the DNS record of example.com');
    expect(covers({ value: 'juice-shop.lab', verificationMethod: 'lab' })).toBe('Practice target');
    expect(covers({ type: 'cidr', value: '10.0.0.0/8' })).toBe('On your network, named in NULL_AI_PRIVATE_NETWORKS');
    expect(covers({ type: 'cidr', value: '203.0.113.7/32', verificationMethod: 'http_well_known' })).toBe('Public address');
  });

  it('offers to cover the subdomains only where a file proved one host', () => {
    expect(targetStateOf(verified({ verificationMethod: 'http_well_known' })).next).toEqual({
      label: 'Cover subdomains',
      method: 'dns_txt',
    });
    expect(targetStateOf(verified()).next).toBeNull();
    expect(targetStateOf(verified({ verificationMethod: 'lab' })).next).toBeNull();
    expect(targetStateOf(verified({ type: 'cidr', value: '10.0.0.0/8' })).next).toBeNull();
  });

  it('says until when a target is tested once its proof is gone', () => {
    const proofMissingSince = '2026-08-01T12:00:00.000Z';
    const state = targetStateOf(verified({ proofMissingSince }));

    expect(state).toMatchObject({
      label: 'Proof missing',
      tone: 'warning',
      next: { label: 'Check again', method: 'dns_txt' },
    });
    expect(state.detail).toBe(`Testing stops on ${testingStopsOn(proofMissingSince)}`);
    expect(testingStopsOn(proofMissingSince)).toMatch(/15/);
  });
});
