import { describe, expect, it } from 'vitest';
import {
  findOutOfReachTargetsInCommand,
  findOutOfReachHostInUrl,
  isNonPublicHost,
  parseIpv4AddressLike,
} from '@/domains/security-ops/scopes/networkTargetPolicy';
import { normalizeScopeTargetValue } from '@/domains/security-ops/scopes/ScopeService';
import {
  findScopeDomainBoundaryConflict,
  resolveDomainScopeBoundary,
} from '@/domains/security-ops/scopes/scopeTargetBoundary';

it('stores a target in one form, however it was typed', () => {
  expect(normalizeScopeTargetValue('cidr', ' 203.0.113.10 ')).toBe('203.0.113.10/32');
  expect(normalizeScopeTargetValue('cidr', '10.0.0.0/16')).toBe('10.0.0.0/16');
  expect(normalizeScopeTargetValue('domain', 'https://www.Example.com/path?q=1')).toBe('example.com');
});

describe('scope domain boundary helpers', () => {
  it('groups apex and subdomain targets under the same registrable boundary', () => {
    expect(resolveDomainScopeBoundary('api.example.co.uk')).toBe('example.co.uk');
    expect(findScopeDomainBoundaryConflict([
      { type: 'domain', value: 'example.co.uk' },
      { type: 'domain', value: 'api.example.co.uk' },
      { type: 'domain', value: 'admin.api.example.co.uk' },
    ])).toBeNull();
  });

  it('rejects unrelated domain roots in the same scope', () => {
    const conflict = findScopeDomainBoundaryConflict([
      { type: 'domain', value: 'example.com' },
      { type: 'domain', value: 'other-company.com' },
    ]);

    expect(conflict?.expected.boundary).toBe('example.com');
    expect(conflict?.received.boundary).toBe('other-company.com');
  });

  it('keeps hosted-site tenant domains separate when the platform parent is shared', () => {
    expect(resolveDomainScopeBoundary('admin.shop.myshopify.com')).toBe('shop.myshopify.com');
    expect(resolveDomainScopeBoundary('chihuahua-lizard-b7a6.squarespace.com'))
      .toBe('chihuahua-lizard-b7a6.squarespace.com');

    const conflict = findScopeDomainBoundaryConflict([
      { type: 'domain', value: 'shop.myshopify.com' },
      { type: 'domain', value: 'other-shop.myshopify.com' },
    ]);

    expect(conflict?.expected.boundary).toBe('shop.myshopify.com');
    expect(conflict?.received.boundary).toBe('other-shop.myshopify.com');
  });
});

describe('private and reserved addresses', () => {
  it('extracts blocked network targets from shell commands', () => {
    expect(findOutOfReachTargetsInCommand('nmap -sV 192.168.1.0/24')).toContain('192.168.1.0/24');
    expect(findOutOfReachTargetsInCommand('curl http://169.254.169.254/latest/meta-data')).toContain('169.254.169.254');
    expect(findOutOfReachTargetsInCommand('curl https://example.com')).toEqual([]);
  });

  it('recognizes alternate IPv4 address forms used by URL parsers and network tools', () => {
    expect(parseIpv4AddressLike('127.1')).toBe(0x7f000001);
    expect(parseIpv4AddressLike('0177.0.0.1')).toBe(0x7f000001);
    expect(parseIpv4AddressLike('0x7f000001', { allowSingleNumber: true })).toBe(0x7f000001);
    expect(parseIpv4AddressLike('2130706433', { allowSingleNumber: true })).toBe(0x7f000001);

    expect(findOutOfReachTargetsInCommand('curl http://2130706433/')).toContain('127.0.0.1');
    expect(findOutOfReachTargetsInCommand('curl http://0x7f000001/')).toContain('127.0.0.1');
    expect(findOutOfReachTargetsInCommand('nmap 0300.0250.0001.0001')).toContain('0300.0250.0001.0001');
  });

  it('recognizes blocked localhost and IPv6 private/reserved hosts', () => {
    expect(isNonPublicHost('localhost')).toBe(true);
    expect(isNonPublicHost('app.localhost')).toBe(true);
    expect(isNonPublicHost('::1')).toBe(true);
    expect(isNonPublicHost('::ffff:192.168.1.10')).toBe(true);
    expect(isNonPublicHost('fe80::1')).toBe(true);
    expect(isNonPublicHost('fc00::1')).toBe(true);
    expect(isNonPublicHost('example.com')).toBe(false);
  });

  it('checks only the outbound URL host for direct HTTP/browser tool targets', () => {
    expect(findOutOfReachHostInUrl('http://127.1/admin')).toBe('127.0.0.1');
    expect(findOutOfReachHostInUrl('http://[::ffff:192.168.1.10]/')).toContain('::ffff');
    expect(findOutOfReachHostInUrl('https://example.com/callback?next=http://169.254.169.254')).toBeNull();
  });
});

