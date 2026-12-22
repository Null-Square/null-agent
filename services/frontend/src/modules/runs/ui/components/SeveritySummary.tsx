import { cn } from '@null-ai/design-tokens/ui';

const SEVERITIES = [
  { key: 'critical', color: 'bg-critical' },
  { key: 'high', color: 'bg-high' },
  { key: 'medium', color: 'bg-medium' },
  { key: 'low', color: 'bg-low' },
  { key: 'info', color: 'bg-muted-foreground' },
] as const;

/** How many risks there are, and how bad they are. */
export function SeveritySummary({ findings }: { findings: Array<{ severity?: string | null }> }) {
  if (findings.length === 0) return null;
  const known = new Set<string>(SEVERITIES.map(({ key }) => key));
  const severityOf = (severity?: string | null) => {
    const name = severity?.toLowerCase() ?? '';
    return known.has(name) ? name : 'info';
  };
  const counts = SEVERITIES
    .map((severity) => ({ ...severity, count: findings.filter((finding) => severityOf(finding.severity) === severity.key).length }))
    .filter(({ count }) => count > 0);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <span className="flex items-baseline gap-2">
          <span className="text-3xl font-extrabold tracking-tight text-foreground">{findings.length}</span>
          <span className="text-sm text-muted-foreground">{findings.length === 1 ? 'risk' : 'risks'}</span>
        </span>
        {counts.map(({ key, color, count }) => (
          <span key={key} className="flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className={cn('h-2 w-2', color)} />
            <span><span className="font-mono tabular-nums text-foreground">{count}</span> {key}</span>
          </span>
        ))}
      </div>
      <div aria-hidden className="flex h-1.5 w-full gap-px overflow-hidden">
        {counts.map(({ key, color, count }) => (
          <div key={key} className={cn('h-full min-w-1', color)} style={{ flexGrow: count }} />
        ))}
      </div>
    </div>
  );
}
