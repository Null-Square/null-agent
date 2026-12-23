import type { ZodError, ZodIssue } from 'zod';

const deepest = (issues: readonly ZodIssue[]): number => Math.max(0, ...issues.map((issue) => issue.path.length));

/**
 * Zod only says "Invalid input" where a value may have one of several forms. The form that was meant is the
 * one with the fewest faults, and among equals the one that was followed furthest, so its faults are told.
 */
const unfold = (issue: ZodIssue): ZodIssue[] => {
  if (issue.code !== 'invalid_union') return [issue];
  const [closest] = issue.unionErrors
    .map((error) => error.issues.flatMap(unfold))
    .sort((left, right) => left.length - right.length || deepest(right) - deepest(left));
  return closest?.length ? closest : [issue];
};

/** What is wrong with an input, field by field, for an agent that has to correct it. */
export const describeIssues = (error: ZodError): string =>
  error.issues
    .flatMap(unfold)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
