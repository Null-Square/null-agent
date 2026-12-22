import type { RunActivitySummary } from '@/modules/security-ops/types';

/** One part of a whole: how many of the requests were like this. */
export interface Share {
  key: string;
  label: string;
  count: number;
  tone?: 'success' | 'warning' | 'destructive';
}

type Distribution = RunActivitySummary['distributions']['methods'];
type Timeline = RunActivitySummary['timeline'];

const ANSWERS: Array<Omit<Share, 'count'>> = [
  { key: '2xx', label: 'Success (2xx)', tone: 'success' },
  { key: '3xx', label: 'Redirect (3xx)' },
  { key: '4xx', label: 'Refused (4xx)', tone: 'warning' },
  { key: '5xx', label: 'Server error (5xx)', tone: 'destructive' },
  { key: 'unknown', label: 'No answer' },
];

const RESPONSE_TIMES: Array<Omit<Share, 'count'>> = [
  { key: 'lt_100ms', label: 'Under 100 ms' },
  { key: '100_500ms', label: '100–500 ms' },
  { key: '500_1000ms', label: '0.5–1 s' },
  { key: '1_3s', label: '1–3 s' },
  { key: '3s_plus', label: 'Over 3 s' },
];

/** In their own order, not by how often they occur: fast to slow, good to bad. */
const inOrder = (kinds: Array<Omit<Share, 'count'>>, items: Distribution): Share[] =>
  kinds
    .map((kind) => ({ ...kind, count: items.find(({ key }) => key === kind.key)?.count ?? 0 }))
    .filter(({ count }) => count > 0);

const MOST_COMMON = 5;
/** The most common ones first, the rest as one. */
const mostCommon = (items: Distribution): Share[] => {
  const sorted = items
    .map(({ key, label, count }) => ({ key, label, count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
  if (sorted.length <= MOST_COMMON) return sorted;
  const rest = sorted.slice(MOST_COMMON - 1);
  return [
    ...sorted.slice(0, MOST_COMMON - 1),
    { key: 'rest', label: 'Others', count: rest.reduce((sum, { count }) => sum + count, 0) },
  ];
};

export const sharesOf = (distributions: RunActivitySummary['distributions']): Array<{ title: string; shares: Share[] }> =>
  [
    { title: 'Answers', shares: inOrder(ANSWERS, distributions.statusCodes) },
    { title: 'Response times', shares: inOrder(RESPONSE_TIMES, distributions.responseTimes) },
    { title: 'Methods', shares: mostCommon(distributions.methods) },
    { title: 'Content', shares: mostCommon(distributions.contentTypes) },
  ].filter(({ shares }) => shares.length > 0);

/** How many lines have a colour of their own. */
export const NAMED_LINES = 4;

export interface RequestLine {
  name: string;
  counts: number[];
}

/** The requests to each host over time. Past the fourth host, the rest is one line. */
export const linesOf = (timeline: Timeline): RequestLine[] => {
  const lines = timeline.hosts.map((host) => ({
    name: host,
    counts: timeline.buckets.map((bucket) => bucket.hosts.find((entry) => entry.host === host)?.count ?? 0),
  }));
  const rest = lines.slice(NAMED_LINES);
  if (rest.length < 2) return lines;
  return [
    ...lines.slice(0, NAMED_LINES),
    {
      name: `${rest.length} other hosts`,
      counts: timeline.buckets.map((_, index) => rest.reduce((sum, { counts }) => sum + counts[index]!, 0)),
    },
  ];
};

/** The end of an axis that reaches at least this far and can be halved: 2, 4, 10, 20, 40, 100, … */
export const axisEnd = (value: number): number => {
  const step = 10 ** Math.floor(Math.log10(Math.max(1, value)));
  return [2, 4, 10].map((factor) => factor * step).find((end) => end >= value)!;
};

export const formatMilliseconds = (ms: number): string => {
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  return ms < 10_000 ? `${(ms / 1_000).toFixed(1)} s` : `${Math.round(ms / 1_000)} s`;
};

const REASONS: Record<string, string> = {
  no_same_run_validated_finding: 'This assessment proved no risk that could be exploited.',
  no_verified_target: 'None of the targets is verified.',
  impact_tolerance_not_full: 'Full exploitation was not allowed when this assessment was started.',
  run_not_manual: 'Only an assessment that a person starts may exploit what it finds.',
  run_not_pentest: 'Only a pentest exploits what it finds.',
  run_cancelled: 'The assessment was cancelled before.',
};

/** Why a phase was skipped or stopped. A code nobody has words for is shown as it is, readable at least. */
export const phaseReason = (reason: string): string => REASONS[reason] ?? reason.replace(/_/gu, ' ');
