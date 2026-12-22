/**
 * IPv4 addresses and ranges, and what they may be used for. The server refuses a target by these
 * rules and the web app explains it with the same ones.
 */

export interface Ipv4CidrRange {
  baseIp: string;
  prefixLen: number;
  start: number;
  end: number;
}

const IPV4_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;

const PRIVATE_IPV4_CIDRS = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'] as const;

/** Everything that is not an address on the internet: private, or with a special meaning. */
export const NON_PUBLIC_IPV4_CIDRS = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '224.0.0.0/4',
  '240.0.0.0/4',
] as const;

export const parseIpv4Address = (value: string): number | null => {
  const trimmed = value.trim();
  if (!IPV4_REGEX.test(trimmed)) return null;
  const octets = trimmed.split('.').map(Number);
  if (octets.some((octet) => octet > 255)) return null;
  return octets.reduce((address, octet) => ((address << 8) | octet) >>> 0, 0);
};

export const parseIpv4CidrRange = (value: string): Ipv4CidrRange | null => {
  const [baseIp, prefix, ...rest] = value.trim().split('/');
  if (!baseIp || prefix === undefined || rest.length > 0 || !/^\d{1,2}$/.test(prefix)) return null;
  const prefixLen = Number(prefix);
  const base = parseIpv4Address(baseIp);
  if (prefixLen > 32 || base === null) return null;

  const size = 2 ** (32 - prefixLen);
  const start = base - (base % size);
  return { baseIp, prefixLen, start, end: start + size - 1 };
};

export const isValidIpv4Cidr = (value: string): boolean => parseIpv4CidrRange(value) !== null;

export const isIpv4InCidr = (ip: string, cidr: string): boolean => {
  const address = parseIpv4Address(ip);
  const range = parseIpv4CidrRange(cidr);
  return address !== null && range !== null && address >= range.start && address <= range.end;
};

export const isIpv4CidrContainedIn = (cidr: string, containerCidr: string): boolean => {
  const range = parseIpv4CidrRange(cidr);
  const container = parseIpv4CidrRange(containerCidr);
  return range !== null && container !== null && range.start >= container.start && range.end <= container.end;
};

export const doesIpv4CidrOverlap = (cidr: string, otherCidr: string): boolean => {
  const range = parseIpv4CidrRange(cidr);
  const other = parseIpv4CidrRange(otherCidr);
  return range !== null && other !== null && range.start <= other.end && other.start <= range.end;
};

export const isPrivateIpv4Cidr = (cidr: string): boolean =>
  PRIVATE_IPV4_CIDRS.some((container) => isIpv4CidrContainedIn(cidr, container));

export const touchesNonPublicIpv4 = (cidr: string): boolean =>
  NON_PUBLIC_IPV4_CIDRS.some((container) => doesIpv4CidrOverlap(cidr, container));

/** `203.0.113.7` for `203.0.113.7/32` or the bare address; null for a name or a wider range. */
export const singleAddressOf = (target: string): string | null => {
  const value = target.trim();
  if (parseIpv4Address(value) !== null) return value;
  const range = parseIpv4CidrRange(value);
  return range?.prefixLen === 32 ? range.baseIp : null;
};

/**
 * What an address or a range is, which decides how it can become a target: `private` is tested when
 * the person named it in NULL_AI_PRIVATE_NETWORKS, `address` proves itself with a file, nobody can
 * prove a `public_range`, and nothing at a `reserved` one may be tested.
 */
export type NetworkTargetKind = 'private' | 'address' | 'public_range' | 'reserved';

/** Null for what is not an IPv4 address or range at all. */
export const networkTargetKind = (value: string): NetworkTargetKind | null => {
  const address = singleAddressOf(value);
  const cidr = address ? `${address}/32` : value;
  if (!isValidIpv4Cidr(cidr)) return null;
  if (isPrivateIpv4Cidr(cidr)) return 'private';
  if (touchesNonPublicIpv4(cidr)) return 'reserved';
  return address ? 'address' : 'public_range';
};
