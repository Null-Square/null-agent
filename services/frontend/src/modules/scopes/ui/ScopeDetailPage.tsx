import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DisclosurePanel,
  ListMetrics,
  ListNotice,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusPill,
} from '@null-ai/design-tokens/ui';
import {
  useScopeDetailQuery,
  useScopeTargetsQuery,
  useRunsQuery,
  useRunnersQuery,
  useAssetsQuery,
  useArchiveScopeMutation,
  useRestoreScopeMutation,
  useUpdateRunnerScopesMutation,
  useUpdateScopeMutation,
  type Runner,
} from '@/modules/security-ops/api';
import { scopeImpactLabel, useScopeDraft } from '@/modules/scopes/model/scopeDraft';
import ScopeSaveBar from './components/ScopeSaveBar';
import TargetsList from './components/TargetsList';
import ScopeTestingBrief from './components/ScopeTestingBrief';
import ScopeComplianceFrameworks from './components/ScopeComplianceFrameworks';
import ScopeCodeSourcePanel from './components/ScopeCodeSource';
import ScopeExclusionsPanel from './components/ScopeExclusionsPanel';
import { TimeAgo } from '@shared/ui/TimeAgo';
import { describeError } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';
import { toastService } from '@shared/services/toastService';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { useOrgPermissions } from '@modules/permissions';

/**
 * ScopeDetailPage — four sections, no rail, one Save for the boundary.
 *
 * The detail rail is a *workflow* (a state, an owner, one primary verb), which
 * is right for a finding you validate and wrong here: a scope has no lifecycle
 * verb, only configuration. So the page is four folded sections — Targets &
 * execution, Rules of engagement, Code, Compliance — and execution binding
 * sits with the targets it governs rather than floating in a sidebar.
 *
 * Every control that changes the testing boundary edits a draft rather than
 * writing on click, and the save bar commits the whole draft in one request.
 * That is what makes a single authorization statement possible: one revision of
 * the contract, one thing to confirm, one statement recorded beside it. The
 * page used to write per click, which forced a consent control onto each panel.
 *
 * Runner binding stays immediate. It does not change what may be tested — it
 * picks where tests run from — so it does not belong in the boundary draft or
 * under its statement.
 */
export default function ScopeDetailPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { activeScopeId, setActiveScopeId } = useScope();
  const [selectedRunnerId, setSelectedRunnerId] = useState('');
  const { id } = useParams<{ id: string }>();
  const scopeQuery = useScopeDetailQuery(id ?? '');
  const scope = scopeQuery.data;
  const { data: targets } = useScopeTargetsQuery(id ?? '');
  const { data: runs } = useRunsQuery({ scopeId: id });
  const { data: assets } = useAssetsQuery({ scopeId: id });
  const { data: allRunners } = useRunnersQuery();
  const updateRunnerScopes = useUpdateRunnerScopesMutation();
  const updateScope = useUpdateScopeMutation();
  const archiveScope = useArchiveScopeMutation();
  const restoreScope = useRestoreScopeMutation();
  const boundary = useScopeDraft(scope, targets ?? [], scope?.exclusions ?? []);
  // Capability-driven gating. `org.scope.write` covers creating, editing and
  // archiving a scope and its targets. Falls back to deny while the snapshot
  // loads, then resolves to the real value (sidebar already hid this route for
  // users without `org.scope.read`). An archived scope is read-only until
  // someone restores it.
  const mayEditScopes = useOrgPermissions().has('org.scope.write');
  const isArchived = scope?.status === 'archived';
  const canManageScope = mayEditScopes && !isArchived;
  const canManageRunnerBinding = canManageScope;

  const backLink = <DetailBackLink label="Scopes" onClick={() => navigate(paths.scopesList)} />;

  usePageTitle(scope?.name);

  if (!scope) return <RecordPlaceholder kind="scope" icon="scope" backLink={backLink} query={scopeQuery} />;

  const scopeId = id ?? '';
  const privateRunners = (allRunners ?? []).filter((runner) => runner.type === 'private');
  const attachedRunnerId = scope.attachedRunner?.id ?? '';
  const attachedRunnerRecord = privateRunners.find((runner) => runner.id === attachedRunnerId) ?? null;
  const attachedRunner = attachedRunnerRecord ?? scope.attachedRunner ?? null;
  const availableRunners = privateRunners.filter((runner) => runner.id !== attachedRunnerId);
  const hasVerifiedTarget = Boolean(targets?.some((target) => target.verified));
  const targetStatus = !targets ? 'Unknown' : hasVerifiedTarget ? 'Verified' : targets.length > 0 ? 'Pending' : 'Missing';
  const hasOnlineRunner = attachedRunner ? ['online', 'busy'].includes(attachedRunner.status) : false;
  const runnerOffline = Boolean(attachedRunner && !hasOnlineRunner);
  const showRunnerBindingControls = !attachedRunner;

  /* One request: the brief, the targets and the exclusions the customer staged,
     with the statement when the change widens the boundary. The API applies it
     all in one transaction, so a half-saved boundary cannot exist. */
  const saveDraft = (authorization: { accepted: true } | undefined) => {
    if (!scopeId) return;
    const draft = boundary.draft;
    updateScope.mutate(
      {
        id: scopeId,
        ...(draft.mission !== undefined ? { mission: draft.mission } : {}),
        ...(draft.impactTolerance !== null ? { impactTolerance: draft.impactTolerance } : {}),
        ...(draft.complianceFrameworks !== null
          ? { complianceFrameworks: draft.complianceFrameworks }
          : {}),
        ...(draft.targetsToAdd.length > 0 || draft.targetIdsToRemove.length > 0
          ? {
              targets: {
                add: draft.targetsToAdd.map(({ type, value }) => ({ type, value })),
                remove: draft.targetIdsToRemove,
              },
            }
          : {}),
        ...(draft.exclusionsToAdd.length > 0 || draft.exclusionIdsToRemove.length > 0
          ? {
              exclusions: {
                add: draft.exclusionsToAdd.map((exclusion) => ({
                  type: exclusion.type,
                  value: exclusion.value,
                })),
                remove: draft.exclusionIdsToRemove,
              },
            }
          : {}),
        ...(authorization ? { authorization } : {}),
      },
      {
        onSuccess: () => {
          boundary.actions.discard();
          toastService.success('Scope saved', 'The testing boundary is updated.');
        },
        onError: (error) => toastService.error('Could not save this scope', describeError(error)),
      },
    );
  };

  const handleArchive = async () => {
    const confirmed = await confirmAction({
      title: `Archive ${scope.name}?`,
      description:
        'Nothing in it is tested any more: running assessments stop and its automations are switched off. Everything it found stays, and you can restore it at any time.',
      confirmLabel: 'Archive scope',
      variant: 'warning',
    });
    if (!confirmed) return;
    archiveScope.mutate(scopeId, {
      onSuccess: ({ runsCancelled, automationsTurnedOff }) => {
        const effects = [
          runsCancelled > 0 ? `${runsCancelled} running ${runsCancelled === 1 ? 'assessment' : 'assessments'} stopped` : null,
          automationsTurnedOff > 0 ? `${automationsTurnedOff} ${automationsTurnedOff === 1 ? 'automation' : 'automations'} switched off` : null,
        ].filter(Boolean);
        toastService.success('Scope archived', effects.length > 0 ? `${effects.join(', ')}.` : undefined);
      },
      onError: (error) => toastService.error('Could not archive this scope', describeError(error)),
    });
  };

  const handleRestore = () => {
    restoreScope.mutate(scopeId, {
      onSuccess: () => toastService.success('Scope restored', 'Its automations stay off until you switch them on.'),
      onError: (error) => toastService.error('Could not restore this scope', describeError(error)),
    });
  };

  const assignRunner = (runnerId: string) => {
    if (!scopeId || !runnerId) return;
    const runner = (allRunners ?? []).find((item) => item.id === runnerId);
    if (!runner) return;

    updateRunnerScopes.mutate(
      { runnerId, scopeIds: [...runner.assignedScopes, scopeId] },
      {
        onSuccess: () => {
          setSelectedRunnerId('');
          toastService.success('Runner attached', `${runner.name} can now test this scope.`);
        },
        onError: (error) => {
          toastService.error('Could not attach the runner', describeError(error));
        },
      },
    );
  };

  const removeRunner = (runner: Runner) => {
    if (!scopeId) return;
    updateRunnerScopes.mutate(
      { runnerId: runner.id, scopeIds: runner.assignedScopes.filter((item) => item !== scopeId) },
      {
        onSuccess: () => toastService.success('Runner detached', `${runner.name} no longer tests this scope.`),
        onError: (error) => toastService.error('Could not detach the runner', describeError(error)),
      },
    );
  };

  return (
    <DetailPageShell backLink={backLink} displayId={scope.id.split('-')[0]}>
      <DetailHeader
        title={scope.name}
        badges={
          <>
            {isArchived ? (
              <StatusPill tone="neutral">Archived</StatusPill>
            ) : (
              <StatusPill tone={hasVerifiedTarget ? 'success' : 'warning'}>{targetStatus}</StatusPill>
            )}
            <StatusPill tone={scope.whiteboxEnabled ? 'signal' : 'neutral'} showDot={false}>
              {scope.whiteboxEnabled ? 'Whitebox' : 'Blackbox'}
            </StatusPill>
          </>
        }
        subline={[
          attachedRunner ? `Tested from this computer and ${attachedRunner.name}` : 'Tested from this computer',
        ]}
        actions={
          isArchived || scopeId === activeScopeId ? null : (
            <Button variant="outline" onClick={() => setActiveScopeId(scopeId)}>
              Work in this scope
            </Button>
          )
        }
      />

      {isArchived ? (
        <ListNotice
          className="mt-8"
          title="This scope is archived"
          description="Nothing in it is tested. Everything it found is still here."
          action={
            mayEditScopes ? (
              <Button loading={restoreScope.isPending} onClick={handleRestore}>Restore scope</Button>
            ) : null
          }
        />
      ) : null}

      <ListMetrics
        className="mt-8"
        label="Scope coverage"
        items={[
          { label: 'Assets discovered', value: assets?.length ?? '—' },
          { label: 'Assessments', value: runs?.length ?? '—' },
        ]}
      />

      {/* Setup reads as a list of decisions: each panel says what it governs
          and what state it is in, folded until you need it. */}
      <div className="mt-8 flex flex-col gap-3">
        {/* Execution lives with the targets it governs — one decision about
            what gets tested and from where, not a target list plus a sidebar. */}
        <DisclosurePanel
          title="Targets & execution"
          description="What may be tested, and where the tests run from."
          defaultOpen={!hasVerifiedTarget}
          state={
            <StatusPill tone={runnerOffline || !hasVerifiedTarget ? 'warning' : 'success'}>
              {runnerOffline ? 'Runner offline' : targetStatus}
            </StatusPill>
          }
        >
          <div className="flex flex-col gap-8">
            <TargetsList
              targets={boundary.effectiveTargets}
              removedTargets={(targets ?? []).filter((target) =>
                boundary.draft.targetIdsToRemove.includes(target.id),
              )}
              scopeId={scopeId}
              canManage={canManageScope}
              onAdd={boundary.actions.addTarget}
              onRemove={boundary.actions.removeTarget}
              onRestore={boundary.actions.restoreTarget}
            />

            <div className="flex flex-col gap-4 border-t border-border pt-6">
              <p className="text-sm text-muted-foreground">
                Tests run from this computer. Attach a private runner to test a network that only it can reach.
              </p>

              {attachedRunner ? (
                <div className="flex flex-col gap-4 border border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 truncate text-[14px] font-semibold text-foreground">
                        {attachedRunner.name}
                      </span>
                      <StatusPill tone={hasOnlineRunner ? 'success' : 'warning'}>
                        {hasOnlineRunner ? 'Online' : 'Offline'}
                      </StatusPill>
                    </div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                      {attachedRunnerRecord?.platform ?? 'Unknown'} · last heartbeat{' '}
                      <TimeAgo date={attachedRunnerRecord?.lastHeartbeatAt ?? null} />
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    className="shrink-0"
                    disabled={!canManageRunnerBinding || !attachedRunnerRecord}
                    onClick={() => (attachedRunnerRecord ? removeRunner(attachedRunnerRecord) : undefined)}
                  >
                    Detach
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-4 border border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[14px] text-foreground">This computer</span>
                  {showRunnerBindingControls ? (
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Select
                        value={selectedRunnerId}
                        onValueChange={setSelectedRunnerId}
                        disabled={!canManageRunnerBinding || availableRunners.length === 0}
                      >
                        <SelectTrigger className="w-full sm:w-[240px]">
                          <SelectValue
                            placeholder={availableRunners.length === 0 ? 'No private runners' : 'Choose a runner'}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {availableRunners.map((runner) => (
                            <SelectItem key={runner.id} value={runner.id}>
                              {runner.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        className="shrink-0"
                        disabled={!canManageRunnerBinding || !selectedRunnerId}
                        loading={updateRunnerScopes.isPending}
                        onClick={() => assignRunner(selectedRunnerId)}
                      >
                        Attach
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}

              {runnerOffline ? (
                <p className="border-l-2 border-warning pl-4 text-sm leading-relaxed text-muted-foreground">
                  Assessments that need this runner wait until it is connected again.
                </p>
              ) : null}
            </div>
          </div>
        </DisclosurePanel>

        {/* Rules of engagement: what must not be tested, how far testing may go,
            and anything specific to aim at. Three decisions, one card. */}
        <DisclosurePanel
          title="Rules of engagement"
          description="What must not be tested, how far testing may go, and anything specific to aim at."
          state={
            <StatusPill tone={boundary.impactTolerance === 'full' ? 'warning' : 'neutral'} showDot={false}>
              {scopeImpactLabel(boundary.impactTolerance)}
            </StatusPill>
          }
        >
          <div className="flex flex-col gap-8">
            <ScopeExclusionsPanel
              exclusions={boundary.effectiveExclusions}
              removedExclusions={(scope.exclusions ?? []).filter((exclusion) =>
                boundary.draft.exclusionIdsToRemove.includes(exclusion.id),
              )}
              canManage={canManageScope}
              onAdd={boundary.actions.addExclusion}
              onRemove={boundary.actions.removeExclusion}
              onRestore={boundary.actions.restoreExclusion}
            />

            <div className="border-t border-border pt-6">
              <ScopeTestingBrief
                mission={boundary.mission}
                impactTolerance={boundary.impactTolerance}
                canManage={canManageScope}
                onChange={boundary.actions.setBrief}
              />
            </div>
          </div>
        </DisclosurePanel>

        {/* The code Code Review reads. It is not part of the testing boundary,
            so it saves on its own rather than through the draft. */}
        <ScopeCodeSourcePanel scopeId={scopeId} canManage={canManageScope} />

        {/* Compliance is reporting, not rules: it maps findings to a framework
            and narrows nothing, so it does not belong under the RoE. */}
        <DisclosurePanel
          title="Compliance"
          description="Optional reporting mappings for this scope."
          state={
            <StatusPill
              tone={boundary.complianceFrameworks.length > 0 ? 'success' : 'neutral'}
              showDot={boundary.complianceFrameworks.length > 0}
            >
              {boundary.complianceFrameworks.length > 0
                ? `${boundary.complianceFrameworks.length} mapped`
                : 'None'}
            </StatusPill>
          }
        >
          <ScopeComplianceFrameworks
            selected={boundary.complianceFrameworks}
            canManage={canManageScope}
            onChange={boundary.actions.setComplianceFrameworks}
          />
        </DisclosurePanel>
      </div>

      {canManageScope && boundary.dirty ? (
        <ScopeSaveBar
          changes={boundary.changes}
          wideningReasons={boundary.wideningReasons}
          impactTolerance={boundary.impactTolerance}
          isSaving={updateScope.isPending}
          onDiscard={boundary.actions.discard}
          onSave={saveDraft}
        />
      ) : null}

      {canManageScope ? (
        <div className="mt-10 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">Stop testing this scope</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Archiving keeps everything it found, and you can restore it at any time.
            </p>
          </div>
          <Button
            variant="outline"
            className="shrink-0"
            loading={archiveScope.isPending}
            onClick={() => void handleArchive()}
          >
            Archive scope
          </Button>
        </div>
      ) : null}
    </DetailPageShell>
  );
}
