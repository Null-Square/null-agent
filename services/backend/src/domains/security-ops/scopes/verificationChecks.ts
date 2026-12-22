/**
 * Target ownership verification I/O — DNS TXT and HTTP well-known checks.
 *
 * Kept as pure, dependency-injectable functions (separate from ScopeService's
 * DB work) so they can be unit-tested and smoke-tested against a real local HTTP
 * server. All record host / file path / expected value logic comes from the
 * shared `@null-ai/contracts` spec, so the server can never check for something
 * different than the instructions the UI shows the user.
 */
import { Resolver } from 'dns/promises';
import { Agent, buildConnector, fetch as undiciFetch } from 'undici';
import {
  dnsVerificationHost,
  expectedVerificationValue,
  httpVerificationUrls,
  singleAddressOf,
  txtRecordsMatchToken,
  valueMatchesToken,
  type TargetProofMethod,
} from '@null-ai/contracts';
import { localSettings } from '@/config/configSchema';
import {
  assertPublicHost,
  isPrivateHostname,
  isPublicAddress,
  type HostGuardResult,
  type HostRejectionReason,
} from '@/shared/net/publicHostGuard';

export type VerificationReason =
  | 'verified'
  | 'not_found' // record/file genuinely absent (not added, or DNS not propagated yet)
  | 'mismatch' // record/file present but value is wrong
  | 'transient' // resolver/network hiccup — safe to retry
  | 'unreachable' // host/TLS could not be reached
  | 'invalid'; // bad input (e.g. missing token)

export interface VerificationCheck {
  verified: boolean;
  /** Categorized outcome so the UI can guide the person (keep polling, or fix the value). */
  reason: VerificationReason;
  message: string;
}

export type ResolveTxtFn = (host: string) => Promise<string[][]>;

const DNS_TIMEOUT_MS = 5_000;
const HTTP_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const invalid = (): VerificationCheck => ({
  verified: false,
  reason: 'invalid',
  message: 'Missing verification token. Re-add the target to generate one.',
});

const defaultResolveTxt: ResolveTxtFn = (host) => {
  // A dedicated resolver gives us a bounded timeout (the bare dns/promises
  // resolveTxt has none). System DNS servers are used.
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 2 });
  return resolver.resolveTxt(host);
};

export async function checkDnsTxt(
  domain: string,
  token: string | null,
  opts: { resolveTxt?: ResolveTxtFn } = {},
): Promise<VerificationCheck> {
  if (!token) {
    return invalid();
  }
  const host = dnsVerificationHost(domain);
  const expected = expectedVerificationValue(token);
  const resolveTxt = opts.resolveTxt ?? defaultResolveTxt;

  try {
    const records = await resolveTxt(host);
    if (txtRecordsMatchToken(records, token)) {
      return { verified: true, reason: 'verified', message: `The TXT record is at ${host}.` };
    }
    return {
      verified: false,
      reason: 'mismatch',
      message: `There is a TXT record at ${host}, but with another value. It has to be: ${expected}`,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code ?? '';
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return {
        verified: false,
        reason: 'not_found',
        message: `There is no TXT record at ${host} yet. A new one can take a few minutes to appear.`,
      };
    }
    return {
      verified: false,
      reason: 'transient',
      message: `The DNS did not answer for ${host}${code ? ` (${code})` : ''}. Try again in a moment.`,
    };
  }
}

type HostGuard = (host: string) => Promise<HostGuardResult>;

/**
 * Looks for the file on the site itself: `target` is a host name, or one public address (asked over
 * plain HTTP, because hardly any address has a certificate of its own).
 */
export async function checkHttpWellKnown(
  target: string,
  token: string | null,
  opts: {
    fetchImpl?: typeof fetch;
    urls?: string[];
    guard?: HostGuard;
    /** Dependency-injection escape hatch for local network smoke tests only. */
    allowedHostnames?: readonly string[];
  } = {},
): Promise<VerificationCheck> {
  if (!token) {
    return invalid();
  }
  const expected = expectedVerificationValue(token);
  const urls = opts.urls ?? httpVerificationUrls(target);

  let sawNotFound = false;
  let mismatchUrl: string | null = null;
  let refusal: string | null = null;

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
    try {
      const outcome = await fetchVerificationFile(url, target, controller.signal, opts);
      if ('refusal' in outcome) {
        refusal ??= outcome.refusal;
        continue;
      }
      const { response, body, finalUrl } = outcome;
      if (!response.ok) {
        sawNotFound = true;
        continue;
      }
      if (Number(response.headers.get('content-length') ?? '0') <= MAX_BODY_BYTES && valueMatchesToken(body, token)) {
        return { verified: true, reason: 'verified', message: `The file is at ${finalUrl}.` };
      }
      mismatchUrl = finalUrl;
    } catch {
      // Connection refused / TLS error / timeout for this candidate — try the next.
    } finally {
      clearTimeout(timer);
    }
  }

  if (mismatchUrl) {
    return {
      verified: false,
      reason: 'mismatch',
      message: `The file at ${mismatchUrl} says something else. It has to contain exactly: ${expected}`,
    };
  }
  if (sawNotFound) {
    return {
      verified: false,
      reason: 'not_found',
      message: `There is no file at ${urls[0]} yet.`,
    };
  }
  return { verified: false, reason: 'unreachable', message: refusal ?? describeNoAnswer(target, urls) };
}

const describeNoAnswer = (target: string, urls: string[]): string => {
  if (singleAddressOf(target)) {
    return `Nothing answered at ${urls[0]}. The address itself has to serve the file, over plain HTTP (port 80).`;
  }
  const hosts = urls.map((url) => safeHost(url)).filter(Boolean).join(' or ');
  return `${hosts || target} did not answer over HTTPS. The site has to be reachable from the internet, with a valid certificate.`;
};

const describeRefusedHost = (host: string, reason: HostRejectionReason): string => {
  if (singleAddressOf(host)) return `${host} is not an address on the internet, so there is no file to fetch from it.`;
  switch (reason) {
    case 'private_address':
    case 'non_public_suffix':
      return `${host} leads to a private address, so a file there proves nothing about a public site. Use the DNS record instead.`;
    case 'denylisted':
      return 'Null AI does not fetch files from .gov, .mil and .int sites. Use the DNS record instead.';
    case 'unresolvable':
      return `${host} has no address on the internet. Check the name, or use the DNS record instead.`;
    default:
      return `A file cannot be fetched from ${host}. Use the DNS record instead.`;
  }
};

/**
 * A practice target the person runs beside Null AI (the compose `lab` profile's Juice Shop) has no
 * DNS zone or web root they could put a proof on. Its proof is that the person named its host, exactly,
 * in NULL_AI_LAB_TARGETS (comma-separated host names). Nothing else verifies this way: a name that
 * exists on the internet is ignored there, because its owner can prove it.
 */
export const labTargetHosts = (env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> =>
  new Set(localSettings(env).NULL_AI_LAB_TARGETS.filter(isPrivateHostname));

/** What NULL_AI_LAB_TARGETS lists but cannot make a practice target. Said once at start. */
export const ignoredLabTargets = (env: NodeJS.ProcessEnv = process.env): string[] =>
  localSettings(env).NULL_AI_LAB_TARGETS.filter((host) => !isPrivateHostname(host));

export const isLabTarget = (host: string, hosts: ReadonlySet<string> = labTargetHosts()): boolean =>
  hosts.has(host.trim().toLowerCase());

/** A proof that can be looked at again: something published, or the person's own list. */
export type StandingProofMethod = TargetProofMethod | 'lab';

export interface StandingProof {
  method: StandingProofMethod;
  /** Where the proof is: the target itself, or the domain above it. */
  host: string;
  token: string | null;
}

/** Is the proof there now? */
export const lookForProof = async ({ method, host, token }: StandingProof): Promise<VerificationCheck> => {
  if (method === 'dns_txt') return checkDnsTxt(host, token);
  if (method === 'http_well_known') return checkHttpWellKnown(host, token);
  return isLabTarget(host)
    ? { verified: true, reason: 'verified', message: `${host} is a practice target.` }
    : { verified: false, reason: 'not_found', message: `${host} is not listed in NULL_AI_LAB_TARGETS.` };
};

const canonicalVerificationHost = (value: string): string =>
  value.trim().toLowerCase().replace(/^www\./u, '');

const isAllowedVerificationHost = (target: string, hostname: string): boolean =>
  canonicalVerificationHost(singleAddressOf(target) ?? target) === canonicalVerificationHost(hostname);

/** The target may be an address; then the address itself is what has to be public. */
const guardVerificationHost: HostGuard = async (host) => {
  if (!singleAddressOf(host)) return assertPublicHost(host);
  return isPublicAddress(host)
    ? { status: 'allowed', hostname: host, addresses: [host] }
    : { status: 'rejected', reason: 'private_address', detail: 'not a public address' };
};

const readCappedBody = async (response: Response): Promise<string> => {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const remaining = MAX_BODY_BYTES - total;
    if (remaining <= 0) {
      await reader.cancel();
      break;
    }
    chunks.push(value.byteLength > remaining ? value.slice(0, remaining) : value);
    total += Math.min(value.byteLength, remaining);
    if (value.byteLength > remaining) {
      await reader.cancel();
      break;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
};

type FileOutcome =
  | { response: Response; body: string; finalUrl: string }
  /** Why the site was not asked, or not followed, in words for the person. */
  | { refusal: string };

/** Fetches ownership evidence with public-IP pinning and per-hop validation. */
const fetchVerificationFile = async (
  initialUrl: string,
  target: string,
  signal: AbortSignal,
  opts: {
    fetchImpl?: typeof fetch;
    guard?: HostGuard;
    allowedHostnames?: readonly string[];
  },
): Promise<FileOutcome> => {
  let currentUrl = initialUrl;
  const guard = opts.guard ?? guardVerificationHost;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const parsed = new URL(currentUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return { refusal: `${initialUrl} redirects to ${parsed.protocol}//, which is not a web page.` };
    }
    if (
      !isAllowedVerificationHost(target, parsed.hostname)
      && !opts.allowedHostnames?.some((host) => host.toLowerCase() === parsed.hostname.toLowerCase())
    ) {
      return {
        refusal: `${initialUrl} redirects to ${parsed.hostname}. The file has to be served by the target itself.`,
      };
    }

    const verdict = await guard(parsed.hostname);
    if (verdict.status !== 'allowed') {
      return { refusal: describeRefusedHost(parsed.hostname, verdict.reason) };
    }

    let agent: Agent | null = null;
    try {
      const response = opts.fetchImpl
        ? await opts.fetchImpl(currentUrl, {
          headers: { accept: 'text/plain, text/*;q=0.9' },
          redirect: 'manual',
          signal,
        })
        : await (async () => {
          const connector = buildConnector({});
          agent = new Agent({
            connect: (options, callback) => connector({
              ...options,
              hostname: verdict.addresses[0],
              host: verdict.addresses[0],
              // An address has no name to ask a certificate for.
              servername: singleAddressOf(parsed.hostname) ? '' : parsed.hostname,
            }, callback),
          });
          return undiciFetch(currentUrl, {
            headers: { accept: 'text/plain, text/*;q=0.9' },
            redirect: 'manual',
            signal,
            dispatcher: agent,
          }) as unknown as Response;
        })();

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get('location');
        if (!location || redirects === MAX_REDIRECTS) break;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      return {
        response,
        body: await readCappedBody(response),
        finalUrl: currentUrl,
      };
    } finally {
      await (agent as Agent | null)?.destroy();
    }
  }
  return { refusal: `${initialUrl} redirects without ever reaching the file.` };
};

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
