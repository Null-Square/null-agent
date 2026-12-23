import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  howToNamePrivateNetwork,
  ignoredOwnNetworkSettings,
  isLabTarget,
  isNamedPrivateNetwork,
  labTargetHosts,
  privateNetworks,
} from '@/domains/security-ops/scopes/ownNetwork';
import { lookForProof } from '@/domains/security-ops/scopes/verificationChecks';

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
    expect(ignoredOwnNetworkSettings(env).labTargets).toEqual(['example.com', '8.8.8.8']);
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

describe('NULL_AI_PRIVATE_NETWORKS', () => {
  const env = { NULL_AI_PRIVATE_NETWORKS: ' 10.20.0.0/24, 192.168.50.7 ,, 203.0.113.0/24, 10.0.0.0/7, printer.lan, 127.0.0.1' };

  it('reads private addresses and ranges, and says which entries it cannot open', () => {
    expect(privateNetworks(env)).toEqual(['10.20.0.0/24', '192.168.50.7/32']);
    expect(ignoredOwnNetworkSettings(env).privateNetworks).toEqual([
      '203.0.113.0/24',
      '10.0.0.0/7',
      'printer.lan',
      '127.0.0.1',
    ]);
  });

  it('covers what lies inside a named range, and nothing beside it', () => {
    const networks = privateNetworks(env);
    for (const inside of ['10.20.0.0/24', '10.20.0.128/25', '10.20.0.9', '192.168.50.7']) {
      expect(isNamedPrivateNetwork(inside, networks)).toBe(true);
    }
    for (const outside of ['10.20.0.0/16', '10.21.0.1', '192.168.50.8', '192.168.50.0/24', '127.0.0.1', 'shop.lab']) {
      expect(isNamedPrivateNetwork(outside, networks)).toBe(false);
    }
  });

  it('opens nothing when it is not set', () => {
    expect(privateNetworks({})).toEqual([]);
  });

  it('is a proof for as long as the range is named', async () => {
    const proof = { method: 'none', host: '10.20.0.0/24', token: null } as const;
    vi.stubEnv('NULL_AI_PRIVATE_NETWORKS', '10.20.0.0/16');
    expect(await lookForProof(proof)).toMatchObject({ verified: true, reason: 'verified' });
    vi.stubEnv('NULL_AI_PRIVATE_NETWORKS', '10.30.0.0/16');
    expect(await lookForProof(proof)).toMatchObject({ verified: false });
  });

  it('tells the person how to open a range', () => {
    expect(howToNamePrivateNetwork('10.20.0.0/24')).toMatch(/^10\.20\.0\.0\/24 .*NULL_AI_PRIVATE_NETWORKS.*\.env/);
  });
});
