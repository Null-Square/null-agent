import { describe, expect, it } from 'vitest';
import {
  buildTargetVerificationInstructions,
  dnsVerificationHost,
  expectedVerificationValue,
  httpVerificationUrls,
  isDomainName,
  isTargetProofMethod,
  normalizeChallengeValue,
  normalizeVerificationDomain,
  proofCoversSubdomains,
  txtRecordsMatchToken,
  valueMatchesToken,
} from './verification.js';

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('verification spec — builders', () => {
  it('builds the canonical DNS host', () => {
    expect(dnsVerificationHost('example.com')).toBe('_nullsquare-verify.example.com');
  });

  it('normalizes protocol/path/port/www before building', () => {
    expect(normalizeVerificationDomain('HTTP://WWW.Example.COM:443/path?q=1#x')).toBe('example.com');
    expect(dnsVerificationHost('https://www.example.com/path')).toBe('_nullsquare-verify.example.com');
    for (const pasted of ['*.example.com', 'example.com.', ' example.com?x=1 ', 'example.com#top', '.example.com']) {
      expect(normalizeVerificationDomain(pasted), pasted).toBe('example.com');
    }
  });

  it('knows a full domain name', () => {
    for (const name of ['example.com', 'api.example.co.uk', 'xn--bcher-kva.example', 'juice-shop.lab']) {
      expect(isDomainName(name), name).toBe(true);
    }
    for (const name of ['localhost', '-bad.example.com', 'bad-.example.com', 'bad_domain.example.com', 'a b.com', 'example..com', '.com', 'example.com.', '']) {
      expect(isDomainName(name), name).toBe(false);
    }
  });

  it('builds the expected value with prefix', () => {
    expect(expectedVerificationValue(TOKEN)).toBe(`ns-verify=${TOKEN}`);
  });

  it('builds apex + www https urls', () => {
    expect(httpVerificationUrls('example.com')).toEqual([
      'https://example.com/.well-known/null-ai-verification.txt',
      'https://www.example.com/.well-known/null-ai-verification.txt',
    ]);
  });

  it('produces internally consistent instructions', () => {
    const i = buildTargetVerificationInstructions('www.example.com', TOKEN);
    expect(i.dnsHost).toBe('_nullsquare-verify.example.com');
    expect(i.expectedValue).toBe(`ns-verify=${TOKEN}`);
    expect(i.httpUrl).toBe('https://example.com/.well-known/null-ai-verification.txt');
    expect(i.httpUrls).toHaveLength(2);
  });

  it('asks an address over plain HTTP, by itself', () => {
    expect(httpVerificationUrls('203.0.113.7/32')).toEqual([
      'http://203.0.113.7/.well-known/null-ai-verification.txt',
    ]);
  });

  it('handles an empty domain without throwing', () => {
    expect(httpVerificationUrls('')).toEqual([]);
    expect(buildTargetVerificationInstructions('', TOKEN).httpUrl).toBe('');
  });
});

describe('verification spec — what a proof covers', () => {
  it('lets only a DNS record cover the subdomains', () => {
    expect(proofCoversSubdomains('dns_txt')).toBe(true);
    for (const method of ['http_well_known', 'lab', 'none', 'manual_review', null, undefined]) {
      expect(proofCoversSubdomains(method)).toBe(false);
    }
  });

  it('counts only what is published as a proof of control', () => {
    expect(isTargetProofMethod('dns_txt')).toBe(true);
    expect(isTargetProofMethod('http_well_known')).toBe(true);
    for (const method of ['lab', 'none', 'manual_review', '', null, undefined]) {
      expect(isTargetProofMethod(method)).toBe(false);
    }
  });
});

describe('verification spec — value matching', () => {
  it('matches the exact prefixed value', () => {
    expect(valueMatchesToken(`ns-verify=${TOKEN}`, TOKEN)).toBe(true);
  });

  it('matches a bare token (missing prefix — common mistake)', () => {
    expect(valueMatchesToken(TOKEN, TOKEN)).toBe(true);
  });

  it('tolerates whitespace, wrapping quotes, BOM, and spacing around "="', () => {
    expect(valueMatchesToken(`  "ns-verify=${TOKEN}"  `, TOKEN)).toBe(true);
    expect(valueMatchesToken(`﻿ns-verify=${TOKEN}\n`, TOKEN)).toBe(true);
    expect(valueMatchesToken(`ns-verify = ${TOKEN}`, TOKEN)).toBe(true);
  });

  it('rejects wrong / empty values', () => {
    expect(valueMatchesToken('ns-verify=nope', TOKEN)).toBe(false);
    expect(valueMatchesToken('', TOKEN)).toBe(false);
    expect(valueMatchesToken(`ns-verify=${TOKEN}`, '')).toBe(false);
  });

  it('is case-sensitive on the token', () => {
    expect(valueMatchesToken(`ns-verify=${TOKEN.toUpperCase()}`, TOKEN)).toBe(false);
  });

  it('normalizeChallengeValue strips quotes/BOM/whitespace', () => {
    expect(normalizeChallengeValue('  "abc"  ')).toBe('abc');
    expect(normalizeChallengeValue('﻿ abc \n')).toBe('abc');
  });
});

describe('verification spec — TXT record matching', () => {
  it('matches a single-chunk record', () => {
    expect(txtRecordsMatchToken([[`ns-verify=${TOKEN}`]], TOKEN)).toBe(true);
  });

  it('joins multi-string chunks of one record', () => {
    expect(txtRecordsMatchToken([['ns-verify=', TOKEN]], TOKEN)).toBe(true);
  });

  it('finds the record alongside unrelated SPF/DKIM records', () => {
    expect(txtRecordsMatchToken([['v=spf1 -all'], [`ns-verify=${TOKEN}`]], TOKEN)).toBe(true);
  });

  it('returns false when nothing matches', () => {
    expect(txtRecordsMatchToken([['v=spf1 -all'], ['ns-verify=nope']], TOKEN)).toBe(false);
    expect(txtRecordsMatchToken([], TOKEN)).toBe(false);
  });
});
