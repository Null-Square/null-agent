/**
 * Scope-target ownership verification — single source of truth.
 *
 * The backend verifier (ScopeService / verificationChecks) and every frontend
 * surface that shows verification instructions (onboarding wizard, scopes modal)
 * MUST derive the DNS host, file path, and expected value from these helpers.
 * That guarantees the instructions a user is told to publish can never drift
 * from what the server actually checks — the exact bug this module prevents.
 */

import { singleAddressOf } from './ipv4.js';

/** DNS TXT label, prepended to the domain → `_nullsquare-verify.example.com`. */
export const DNS_VERIFICATION_HOST_LABEL = '_nullsquare-verify';

/** File path served at the root of the site. */
export const HTTP_VERIFICATION_WELL_KNOWN_PATH = '/.well-known/null-ai-verification.txt';

/** Required prefix on the TXT value / file body. */
export const VERIFICATION_VALUE_PREFIX = 'ns-verify=';

export interface TargetVerificationInstructions {
  /** Full DNS host the TXT record must be created at. */
  dnsHost: string;
  /** Exact TXT value / file body the user must publish. */
  expectedValue: string;
  /** Primary URL the file is fetched from: HTTPS for a name, plain HTTP for an address. */
  httpUrl: string;
  /** All candidate URLs the verifier tries (for a name: apex + www). */
  httpUrls: string[];
}

/** The ways a target can be shown to be under someone's control: something only they can publish. */
export const TARGET_PROOF_METHODS = ['dns_txt', 'http_well_known'] as const;
export type TargetProofMethod = (typeof TARGET_PROOF_METHODS)[number];

export const isTargetProofMethod = (method: string | null | undefined): method is TargetProofMethod =>
  TARGET_PROOF_METHODS.some((known) => known === method);

/**
 * How far a proof reaches. Only whoever runs a DNS zone decides what the names under it are, so a
 * record there covers every subdomain. A file shows control of the one site that serves it, and
 * says nothing about `mail.` or `vpn.` beside it. (Certificate authorities draw the same line: no
 * wildcard certificate for a file.)
 */
export const proofCoversSubdomains = (method: string | null | undefined): boolean =>
  method === 'dns_txt';

/** How often a published proof is looked at again. */
export const PROOF_RECHECK_HOURS = 24;

/** How long a target stays verified after its proof was first found missing. */
export const PROOF_GRACE_DAYS = 14;

/**
 * What a person states by verifying a target. Publishing the token shows control, not the right to
 * have the target tested; only the person knows that. The dialog shows these words and the audit
 * log keeps them with the verification, so nobody has to read old code to learn what was agreed.
 */
export const TARGET_VERIFICATION_STATEMENT =
  'By verifying this target you confirm that you own it, or that its owner has authorized you to test its security.';

/**
 * The host in whatever a person pastes: without protocol, path, port, `www.`, the `*.` that asks for
 * the subdomains too, or the dot that ends a name in a DNS file.
 */
export function normalizeVerificationDomain(domain: string): string {
  return (domain ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/?#:]/, 1)[0]
    .replace(/^(?:\*?\.+)|\.+$/g, '')
    .replace(/^www\./, '');
}

const DOMAIN_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** A full name with at least one dot, in the form it is stored: lower case, no protocol, no path. */
export function isDomainName(value: string): boolean {
  const labels = value.split('.');
  return value.length <= 253 && labels.length > 1 && labels.every((label) => DOMAIN_LABEL.test(label));
}

export function dnsVerificationHost(domain: string): string {
  return `${DNS_VERIFICATION_HOST_LABEL}.${normalizeVerificationDomain(domain)}`;
}

export function expectedVerificationValue(token: string): string {
  return `${VERIFICATION_VALUE_PREFIX}${token}`;
}

/**
 * Apex first, then `www.` — many sites only serve HTTPS on one of the two. An address is asked over
 * plain HTTP: hardly any address has a certificate of its own.
 */
export function httpVerificationUrls(target: string): string[] {
  const address = singleAddressOf(target);
  if (address) {
    return [`http://${address}${HTTP_VERIFICATION_WELL_KNOWN_PATH}`];
  }
  const d = normalizeVerificationDomain(target);
  if (!d) {
    return [];
  }
  return [d, `www.${d}`].map((host) => `https://${host}${HTTP_VERIFICATION_WELL_KNOWN_PATH}`);
}

export function buildTargetVerificationInstructions(
  target: string,
  token: string,
): TargetVerificationInstructions {
  const httpUrls = httpVerificationUrls(target);
  return {
    dnsHost: dnsVerificationHost(target),
    expectedValue: expectedVerificationValue(token),
    httpUrl: httpUrls[0] ?? '',
    httpUrls,
  };
}

/**
 * Normalize a published TXT value / file body for comparison. `trim()` also
 * removes a leading/trailing UTF-8 BOM (U+FEFF is ECMAScript whitespace); we
 * then drop one layer of wrapping double quotes that some DNS panels add.
 */
export function normalizeChallengeValue(raw: string): string {
  let v = (raw ?? '').trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

/**
 * Tolerant match of one published value against the expected token. Accepts the
 * value with or without the `ns-verify=` prefix (a user pasting just the token
 * is the most common mistake), with flexible spacing around `=`. The token
 * itself must match exactly — tokens are random lowercase hex, so this is safe.
 */
export function valueMatchesToken(rawValue: string, token: string): boolean {
  if (!token) {
    return false;
  }
  const v = normalizeChallengeValue(rawValue);
  // Bare token (user pasted just the token without the prefix).
  if (v === token) {
    return true;
  }
  // `ns-verify=<token>`, tolerating spacing around `=`.
  const match = /^ns-verify\s*=\s*(.+)$/i.exec(v);
  return match?.[1].trim() === token;
}

/**
 * Match Node's `resolveTxt` shape (`string[][]` — one chunk array per record)
 * against the token. Chunks of a single record are joined before comparison,
 * per the DNS spec for multi-string TXT records.
 */
export function txtRecordsMatchToken(records: string[][], token: string): boolean {
  return records.some((chunks) => valueMatchesToken(chunks.join(''), token));
}
