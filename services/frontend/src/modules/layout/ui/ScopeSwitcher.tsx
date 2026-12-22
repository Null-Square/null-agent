import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Logo, Select, SelectContent, SelectItem, SelectTrigger } from '@null-ai/design-tokens/ui';

import { useScope } from '@shared/contexts/ScopeContext';
import { cn } from '@shared/lib/utils';

const describeScope = (targetCount?: number) => {
  if (targetCount === undefined) return null;
  if (targetCount === 0) return 'No target yet';
  return targetCount === 1 ? '1 target' : `${targetCount} targets`;
};

/**
 * Which scope the app is showing. Every list and figure in the app belongs to
 * one scope, so its name sits at the top of the rail and switches from there.
 */
export function ScopeSwitcher({
  expanded,
  onOpenChange,
}: {
  expanded: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { activeScopeId, setActiveScopeId, scopes } = useScope();
  const activeName = scopes.find((scope) => scope.id === activeScopeId)?.name ?? 'No scope yet';

  return (
    <Select value={activeScopeId ?? ''} onValueChange={setActiveScopeId} onOpenChange={onOpenChange}>
      <SelectTrigger
        data-tour="scope-selector"
        aria-label={`Scope: ${activeName}. Switch scope`}
        title={activeName}
        className={cn(
          'h-[72px] rounded-none border-none bg-transparent hover:bg-muted/10',
          expanded ? 'px-6' : 'justify-center gap-1.5 px-0',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Logo alt="" className={cn('shrink-0 object-contain', expanded ? 'h-8 w-8' : 'h-7 w-7')} />
          {expanded ? (
            <div className="flex min-w-0 flex-col items-start text-left">
              <span className="text-[11px] text-muted-foreground">Scope</span>
              <span className="max-w-[130px] truncate text-sm font-semibold">{activeName}</span>
            </div>
          ) : null}
        </div>
      </SelectTrigger>
      <SelectContent className="w-[260px] border border-border bg-background p-1.5">
        <p className="mb-1.5 border-b border-border px-3 py-2 text-xs text-muted-foreground">Scopes</p>
        {scopes.map((scope) => {
          const detail = describeScope(scope.targetCount);
          return (
            <SelectItem key={scope.id} value={scope.id} className="cursor-pointer py-2.5 pl-4 pr-3">
              <span className="block truncate text-sm font-semibold">{scope.name}</span>
              {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
            </SelectItem>
          );
        })}
        <div className="mt-1.5 border-t border-border pt-1.5">
          <Link
            to="/scopes"
            className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <Plus className="h-4 w-4" />
            Manage scopes
          </Link>
        </div>
      </SelectContent>
    </Select>
  );
}
