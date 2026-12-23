import { isIpv4CidrContainedIn, isPrivateIpv4Cidr } from '@null-ai/contracts';
import { localSettings } from '@/config/configSchema';
import { isPrivateHostname } from '@/shared/net/publicHostGuard';

/**
 * What the person who runs Null AI named in `.env` as theirs to test. None of it can publish a proof
 * the way a site on the internet can, so naming it is the proof, for as long as it stays named:
 *
 *   NULL_AI_LAB_TARGETS        practice targets beside Null AI, by exact host name (Juice Shop)
 *   NULL_AI_PRIVATE_NETWORKS   private addresses and ranges this computer reaches
 *
 * sandbox-gateway reads NULL_AI_PRIVATE_NETWORKS too and lets a sandbox reach no other private
 * address. This module says what is allowed; the gateway is what stops the rest.
 */

/** A name that exists on the internet is ignored in NULL_AI_LAB_TARGETS: its owner can prove it. */
export const labTargetHosts = (env: NodeJS.ProcessEnv = process.env): ReadonlySet<string> =>
  new Set(localSettings(env).NULL_AI_LAB_TARGETS.filter(isPrivateHostname));

export const isLabTarget = (host: string, hosts: ReadonlySet<string> = labTargetHosts()): boolean =>
  hosts.has(host.trim().toLowerCase());

const asCidr = (addressOrRange: string): string =>
  addressOrRange.includes('/') ? addressOrRange : `${addressOrRange}/32`;

/** Only ranges inside 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16 can be named. */
export const privateNetworks = (env: NodeJS.ProcessEnv = process.env): string[] =>
  localSettings(env).NULL_AI_PRIVATE_NETWORKS.map(asCidr).filter(isPrivateIpv4Cidr);

/** Is this private address or range inside one the person named? */
export const isNamedPrivateNetwork = (
  addressOrRange: string,
  networks: readonly string[] = privateNetworks(),
): boolean => networks.some((network) => isIpv4CidrContainedIn(asCidr(addressOrRange), network));

/** What the two settings name but cannot open. Said once at start. */
export const ignoredOwnNetworkSettings = (
  env: NodeJS.ProcessEnv = process.env,
): { labTargets: string[]; privateNetworks: string[] } => {
  const settings = localSettings(env);
  return {
    labTargets: settings.NULL_AI_LAB_TARGETS.filter((host) => !isPrivateHostname(host)),
    privateNetworks: settings.NULL_AI_PRIVATE_NETWORKS.filter((range) => !isPrivateIpv4Cidr(asCidr(range))),
  };
};

/** For the person who adds or tests a private range that is not named yet. */
export const howToNamePrivateNetwork = (range: string): string =>
  `${range} is on a private network, which the sandbox cannot reach yet. Name it in NULL_AI_PRIVATE_NETWORKS in the .env file, run "docker compose up -d", then try again.`;
