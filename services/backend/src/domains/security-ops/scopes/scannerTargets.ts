import { parseIpv4Address, parseIpv4CidrRange } from '@null-ai/contracts';
import { tokenizeCommand } from './networkTargetPolicy';

/**
 * Which hosts a command aims an attack tool at, so that a scanner pointed outside of the scope can
 * be refused before it starts. Only what is plainly written counts: the value of the tool's target
 * option, or its argument. A host in a header, a payload, a proxy setting or a file is none of it,
 * and what a script does by itself is not read at all.
 */

const URL_OPTIONS = ['-u', '--url'];

/** Tools that take their target as the value of an option. */
const TARGET_OPTIONS: Record<string, readonly string[]> = {
  arjun: URL_OPTIONS,
  dirsearch: URL_OPTIONS,
  ffuf: ['-u'],
  gobuster: [...URL_OPTIONS, '-d', '--domain'],
  gospider: ['-s', '--site'],
  httpx: ['-u', '-target'],
  'jwt-tool': ['-t', '--targeturl'],
  katana: ['-u'],
  naabu: ['-host'],
  nikto: ['-h', '-host'],
  nuclei: ['-u', '-target'],
  schemathesis: [...URL_OPTIONS, '--base-url'],
  sqlmap: URL_OPTIONS,
  tlsx: ['-u', '-host'],
};

/** Tools that take their target as an argument, with the options whose value is something else. */
const TARGET_ARGUMENTS: Record<string, ReadonlySet<string>> = {
  nmap: new Set([
    '-oX', '-oN', '-oG', '-oA', '-oS', '-iL', '-iR', '-p', '-e', '-S', '-D', '-sI', '--exclude', '--excludefile',
    '--dns-servers', '--proxies', '--script', '--script-args', '--script-args-file', '--stylesheet', '--resume',
    '--data-string', '--version-intensity', '--top-ports', '--max-rate', '--min-rate', '--host-timeout',
  ]),
  'testssl.sh': new Set([
    '--jsonfile', '--jsonfile-pretty', '--csvfile', '--htmlfile', '--logfile', '-oJ', '-oj', '-oC', '-oH', '-oL', '-oA', '-oa',
    '--proxy', '--ip', '--file', '-iL', '--openssl', '--add-ca', '-t', '--starttls', '--sneaky', '--severity',
  ]),
  wafw00f: new Set(['-o', '--output', '-p', '--proxy', '-H', '--headers', '-t', '--test', '-i', '--input-file', '-f', '--format']),
};

/** Tools whose target follows a word of theirs, as in `dalfox url https://shop.example`. */
const TARGET_WORDS: Record<string, ReadonlySet<string>> = {
  dalfox: new Set(['url']),
  kr: new Set(['scan', 'brute']),
  schemathesis: new Set(['run']),
};

const nameOf = (value: string): string =>
  (value.toLowerCase().split('/').pop() ?? '').replace(/^jwt_tool(?:\.py)?$/u, 'jwt-tool').replace(/\.py$/u, '');

/** The host of a URL, a host name or an address with its range, or null for anything else. */
const hostOf = (value: string): string | null => {
  const [, scheme, rest] = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(?:[^/@\s]*@)?(\S+)$/iu.exec(value.trim()) ?? [];
  if (!rest) return null;
  if (!scheme && parseIpv4CidrRange(rest)) return rest;
  const host = rest.split(/[/?#]/u)[0]!.replace(/:\d+$/u, '').toLowerCase();
  if (parseIpv4Address(host) !== null) return host;
  return /^(?:[a-z0-9_-]+\.)+[a-z][a-z0-9-]+$/u.test(host) ? host : null;
};

/** The hosts and address ranges that the attack tools of a command are plainly aimed at. */
export const findScannerTargets = (command: string): string[] => {
  const targets = new Set<string>();
  const add = (value: string | undefined): void => {
    // Several tools take a list; a comma inside a URL leaves parts that are no host.
    for (const part of value?.split(',') ?? []) {
      const host = hostOf(part);
      if (host) targets.add(host);
    }
  };

  // The tool a token belongs to: the first known one of its command, also behind `timeout 60` and the like.
  let tool = '';
  for (const { value, previous } of tokenizeCommand(command)) {
    if (previous === undefined) tool = '';
    if (!tool) {
      const name = nameOf(value);
      if (name in TARGET_OPTIONS || name in TARGET_ARGUMENTS || name in TARGET_WORDS) tool = name;
      continue;
    }
    const options = TARGET_OPTIONS[tool];
    if (options) {
      const inline = options.find((option) => value.startsWith(`${option}=`));
      if (inline) add(value.slice(inline.length + 1));
      else if (previous !== undefined && options.includes(previous)) add(value);
    }
    if (TARGET_WORDS[tool]?.has(previous ?? '')) add(value);
    if (TARGET_ARGUMENTS[tool] && !value.startsWith('-') && !TARGET_ARGUMENTS[tool]!.has(previous ?? '')) add(value);
  }
  return [...targets].sort();
};

/** The refusal the agent reads. */
export const describeOutsideScope = (hosts: readonly string[]): string =>
  `Scanners may only be aimed at the verified targets of this scope, and these are not among them: ${hosts.join(', ')}. `
  + 'Use the verified name of a target instead of its address. Leave out everything else, and say in the report what was not tested because of it.';
