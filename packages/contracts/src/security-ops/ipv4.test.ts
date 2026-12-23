import { describe, expect, it } from 'vitest';
import {
  doesIpv4CidrOverlap,
  isIpv4CidrContainedIn,
  isIpv4InCidr,
  networkTargetKind,
  parseIpv4Address,
  parseIpv4CidrRange,
  singleAddressOf,
} from './ipv4.js';

describe('IPv4 ranges', () => {
  it('reads addresses, and nothing that only looks like one', () => {
    expect(parseIpv4Address('255.255.255.255')).toBe(0xffffffff);
    expect(parseIpv4Address(' 10.0.0.1 ')).toBe(0x0a000001);
    for (const value of ['256.0.0.1', '10.0.0', '10.0.0.0.1', '1e1.0.0.1', '', 'example.com']) {
      expect(parseIpv4Address(value), value).toBeNull();
    }
  });

  it('reads a range as all the addresses in it, wherever its first part points', () => {
    expect(parseIpv4CidrRange('10.1.2.200/24')).toMatchObject({ start: 0x0a010200, end: 0x0a0102ff });
    expect(parseIpv4CidrRange('0.0.0.0/0')).toMatchObject({ start: 0, end: 0xffffffff });
    for (const value of ['10.0.0.0', '10.0.0.0/33', '10.0.0.0/-1', '10.0.0.0/8/8', '10.0.0.0/', '10.0.0.0/8x']) {
      expect(parseIpv4CidrRange(value), value).toBeNull();
    }
  });

  it('knows what lies inside a range and what only touches it', () => {
    expect(isIpv4InCidr('10.0.0.130', '10.0.0.128/25')).toBe(true);
    expect(isIpv4InCidr('10.0.0.127', '10.0.0.128/25')).toBe(false);
    expect(isIpv4CidrContainedIn('10.1.0.0/16', '10.0.0.0/8')).toBe(true);
    expect(isIpv4CidrContainedIn('10.0.0.0/7', '10.0.0.0/8')).toBe(false);
    expect(doesIpv4CidrOverlap('10.0.0.0/7', '10.0.0.0/8')).toBe(true);
    expect(doesIpv4CidrOverlap('12.0.0.0/8', '10.0.0.0/8')).toBe(false);
  });

  it('tells one address from a name and from a range', () => {
    expect(singleAddressOf('203.0.113.7')).toBe('203.0.113.7');
    expect(singleAddressOf(' 203.0.113.7/32 ')).toBe('203.0.113.7');
    for (const target of ['203.0.113.0/24', '203.0.113.7/3', '203.0.113', '203.0.113.256', '203.0.113.7/32/1', 'example.com', '']) {
      expect(singleAddressOf(target), target).toBeNull();
    }
  });

  it.each([
    ['192.168.1.10', 'private'],
    ['172.16.0.0/12', 'private'],
    ['8.8.8.8', 'address'],
    ['8.8.8.8/32', 'address'],
    ['8.8.8.0/24', 'public_range'],
    ['169.254.169.254', 'reserved'],
    ['127.0.0.1/32', 'reserved'],
    ['0.0.0.0/0', 'reserved'],
    ['10.0.0.0/7', 'reserved'],
    ['example.com', null],
    ['10.0.0.0/40', null],
  ])('sorts %s as %s', (value, kind) => {
    expect(networkTargetKind(value)).toBe(kind);
  });
});
