import { useState } from 'react';
import {
  Button,
  ListEmptyState,
  RecordTable,
  StatusPill,
} from '@null-ai/design-tokens/ui';
import { TimeAgo } from '@shared/ui/TimeAgo';
import AddTargetModal from './AddTargetModal';
import TargetVerificationModal from './TargetVerificationModal';
import type { ScopeTarget } from '@/modules/security-ops/api';
import type { PendingTarget } from '@/modules/scopes/model/scopeDraft';
import { targetName, targetStateOf, type TargetState } from '@/modules/scopes/model/targetState';

export type TargetRow = ScopeTarget | (PendingTarget & { pending: true });

interface TargetsListProps {
  /** Server targets minus staged removals, plus staged additions. */
  targets: TargetRow[];
  /** Ids the draft will delete on Save, shown so they can be put back. */
  removedTargets: ScopeTarget[];
  scopeId: string;
  canManage: boolean;
  onAdd: (target: Omit<PendingTarget, 'key'>) => void;
  onRemove: (target: TargetRow) => void;
  onRestore: (targetId: string) => void;
}

const isPending = (target: TargetRow): target is PendingTarget & { pending: true } =>
  'pending' in target && target.pending === true;

const rowKey = (target: TargetRow): string => (isPending(target) ? target.key : target.id);

export default function TargetsList({
  targets,
  removedTargets,
  scopeId,
  canManage,
  onAdd,
  onRemove,
  onRestore,
}: TargetsListProps) {
  const [showAddTarget, setShowAddTarget] = useState(false);
  /* Verification still writes immediately: proving control of a domain is not a
     boundary change, and holding a DNS check in a draft would mean the customer
     could not see whether the record they just published was found. */
  const [verifyingTarget, setVerifyingTarget] = useState<ScopeTarget | null>(null);

  const stateOf = (target: TargetRow): TargetState =>
    isPending(target)
      ? { label: 'Unsaved', tone: 'signal', detail: 'Added when you save', next: null }
      : targetStateOf(target, targets);

  const savedTargets = targets.filter((target): target is ScopeTarget => !isPending(target));
  const unverifiedCount = savedTargets.filter((target) => !target.verified).length;
  const summaryLine = (() => {
    if (targets.length === 0) return 'Nothing can be tested yet.';
    if (savedTargets.length === 0) return 'Save the scope to add these targets.';
    if (unverifiedCount > 0) return `${unverifiedCount} of ${savedTargets.length} not verified. Only verified targets are tested.`;
    return savedTargets.length === 1 ? 'Verified and ready to test.' : `All ${savedTargets.length} are verified and ready to test.`;
  })();

  return (
    <div className="flex flex-col gap-5">
      {/* No sub-heading here: the panel above is already called "Targets &
          execution", so a "Targets" heading plus a "Target" column header would
          be the same noun three times down one column. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-muted-foreground">{summaryLine}</p>
        {canManage ? (
          <Button variant="outline" className="shrink-0" onClick={() => setShowAddTarget(true)}>
            Add target
          </Button>
        ) : (
          <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            Read only
          </span>
        )}
      </div>

      {targets.length === 0 ? (
        <ListEmptyState
          className="border-0"
          icon="domain"
          title="No targets yet"
          description="A target is a domain, a public address or a private network. Assessments touch nothing else."
        />
      ) : (
        <RecordTable
          rows={targets}
          getRowKey={rowKey}
          hideHeader
          title={targetName}
          actionsWidth="208px"
          stackActions
          subtitle={(target) => (
            <span className="whitespace-normal">
              {stateOf(target).detail}
              {!isPending(target) && target.verifiedAt ? <> · verified <TimeAgo date={target.verifiedAt} /></> : null}
            </span>
          )}
          columns={[
            {
              key: 'state',
              header: 'Verification',
              width: '180px',
              render: (target) => {
                const { label, tone } = stateOf(target);
                return <StatusPill tone={tone}>{label}</StatusPill>;
              },
              showOnMobile: true,
            },
          ]}
          actions={
            canManage
              ? (target) => {
                  const { next } = stateOf(target);
                  const removeLabel = isPending(target) ? 'Discard' : 'Remove';
                  return (
                    <>
                      {next && !isPending(target) ? (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`${next.label}: ${targetName(target)}`}
                          onClick={() => setVerifyingTarget(target)}
                        >
                          {next.label}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        aria-label={`${removeLabel}: ${targetName(target)}`}
                        onClick={() => onRemove(target)}
                      >
                        {removeLabel}
                      </Button>
                    </>
                  );
                }
              : undefined
          }
        />
      )}

      {/* A removal is a staged change like any other, so it stays visible and
          reversible until Save rather than vanishing on click. */}
      {removedTargets.length > 0 ? (
        <div className="divide-y divide-border border border-border">
          {removedTargets.map((target) => (
            <div key={target.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0 truncate font-mono text-[13px] text-muted-foreground line-through">
                {targetName(target)}
              </span>
              <div className="flex shrink-0 items-center gap-3">
                <StatusPill tone="warning" showDot={false}>
                  Removed on save
                </StatusPill>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Undo: ${targetName(target)}`}
                  onClick={() => onRestore(target.id)}
                >
                  Undo
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <AddTargetModal
        open={showAddTarget}
        existingTargets={targets}
        onAdd={onAdd}
        onClose={() => setShowAddTarget(false)}
      />

      <TargetVerificationModal
        open={!!verifyingTarget}
        target={verifyingTarget}
        scopeId={scopeId}
        onClose={() => setVerifyingTarget(null)}
      />
    </div>
  );
}
