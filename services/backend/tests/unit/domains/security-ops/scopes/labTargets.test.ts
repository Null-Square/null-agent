import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ignoredLabTargets,
  isLabTarget,
  labTargetHosts,
  lookForProof,
} from '@/domains/security-ops/scopes/verificationChecks';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('NULL_AI_LAB_TARGETS', () => {
  it('reads a comma list, trimming and lowercasing each host and dropping empty items', () => {
    expect([...labTargetHosts({ NULL_AI_LAB_TARGETS: ' Juice-Shop.lab , ,dvwa.lab ' })]).toEqual([
      'juice-shop.lab',
      'dvwa.lab',
    ]);
  });

  it('takes private names only: a site on the internet proves itself like any other', () => {
    const env = { NULL_AI_LAB_TARGETS: 'juice-shop.lab,example.com,8.8.8.8,shop,app.home.arpa' };
    expect([...labTargetHosts(env)]).toEqual(['juice-shop.lab', 'shop', 'app.home.arpa']);
    expect(ignoredLabTargets(env)).toEqual(['example.com', '8.8.8.8']);
  });

  it('compares a host to the list exactly, ignoring only case and surrounding space', () => {
    const hosts = labTargetHosts({ NULL_AI_LAB_TARGETS: 'juice-shop.lab' });
    expect(isLabTarget(' JUICE-SHOP.LAB ', hosts)).toBe(true);
    for (const host of ['x.juice-shop.lab', 'shop.lab', 'juice-shop.la', 'juice-shop.lab.example.com', 'juice-shop.lab.']) {
      expect(isLabTarget(host, hosts)).toBe(false);
    }
  });

  it('is a proof for as long as the host is listed', async () => {
    const proof = { method: 'lab', host: 'juice-shop.lab', token: null } as const;
    vi.stubEnv('NULL_AI_LAB_TARGETS', 'juice-shop.lab');
    expect(await lookForProof(proof)).toMatchObject({ verified: true, reason: 'verified' });
    vi.stubEnv('NULL_AI_LAB_TARGETS', '');
    expect(await lookForProof(proof)).toMatchObject({ verified: false, reason: 'not_found' });
  });
});
