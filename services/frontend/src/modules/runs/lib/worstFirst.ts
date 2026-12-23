import { SEVERITY_ORDER } from '@null-ai/design-tokens/ui';

const rankOf = (severity: string | null | undefined): number => {
  const rank = SEVERITY_ORDER.findIndex((name) => name === severity?.trim().toLowerCase());
  return rank === -1 ? SEVERITY_ORDER.length : rank;
};

/** The same risks, the most severe ones first. */
export const worstFirst = <T extends { severity?: string | null }>(risks: readonly T[]): T[] =>
  [...risks].sort((left, right) => rankOf(left.severity) - rankOf(right.severity));
