import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  DetailBackLink,
  DetailHeader,
  DetailPageShell,
  DisclosurePanel,
  ListMetrics,
  ListNotice,
  StatusPill,
} from '@null-ai/design-tokens/ui';
import {
  useScopeDetailQuery,
  useScopeTargetsQuery,
  useRunsQuery,
  useAssetsQuery,
  useArchiveScopeMutation,
  useRestoreScopeMutation,
  useUpdateScopeMutation,
} from '@/modules/security-ops/api';
import { scopeImpactLabel, useScopeDraft } from '@/modules/scopes/model/scopeDraft';
import ScopeSaveBar from './components/ScopeSaveBar';
import TargetsList from './components/TargetsList';
import ScopeTestingBrief from './components/ScopeTestingBrief';
import ScopeComplianceFrameworks from './components/ScopeComplianceFrameworks';
import ScopeCodeSourcePanel from './components/ScopeCodeSource';
import ScopeExclusionsPanel from './components/ScopeExclusionsPanel';
import { describeError } from '@shared/lib/apiError';
import { confirmAction } from '@shared/services/confirmAction';
import { toastService } from '@shared/services/toastService';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { usePageTitle } from '@shared/hooks/usePageTitle';
import { listAsLeft } from '@shared/lib/listAddress';
import { RecordPlaceholder } from '@shared/ui/LoadState';
import { useOrgPermissions } from '@modules/permissions';

/**
 * ScopeDetailPage — four sections, no rail, one Save for the boundary.
 *
 * The detail rail is a *workflow* (a state, an owner, one primary verb), which
 * is right for a finding you validate and wrong here: a scope has no lifecycle
 * verb, only configuration. So the page is four folded sections — Targets,
 * Rules of engagement, Code, Compliance.
 *
 * Every control that changes the testing boundary edits a draft rather than
 * writing on click, and the save bar commits the whole draft in one request.
 * That is what makes a single authorization statement possible: one revision of
 * the contract, one thing to confirm, one statement recorded beside it. The
 * page used to write per click, which forced a consent control onto each panel.
 */
export default function ScopeDetailPage() {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const { activeScopeId, setActiveScopeId } = useScope();
  const { id } = useParams<{ id: string }>();
  const scopeQuery = useScopeDetailQuery(id ?? '');
  const scope = scopeQuery.data;
  const { data: targets } = useScopeTargetsQuery(id ?? '');
  const { data: runs } = useRunsQuery({ scopeId: id });
  const { data: assets } = useAssetsQuery({ scopeId: id });
  const updateScope = useUpdateScopeMutation();
  const archiveScope = useArchiveScopeMutation();
  const restoreScope = useRestoreScopeMutation();
  const boundary = useScopeDraft(scope, targets ?? [], scope?.exclusions ?? []);
  // Why a save was refused belongs to the changes it was about. With them it goes.
  const { reset: forgetSave } = updateScope;
  useEffect(() => {
    if (!boundary.dirty) forgetSave();
  }, [boundary.dirty, forgetSave]);
  // Capability-driven gating. `org.scope.write` covers creating, editing and
  // archiving a scope and its targets. Falls back to deny while the snapshot
  // loads, then resolves to the real value (sidebar already hid this route for
  // users without `org.scope.read`). An archived scope is read-only until
  // someone restores it.
  const mayEditScopes = useOrgPermissions().has('org.scope.write');
  const isArchived = scope?.status === 'archived';
  const canManageScope = mayEditScopes && !isArchived;

  const backLink = <DetailBackLink label="Scopes" onClick={() => navigate(listAsLeft(paths.scopesList))} />;

  usePageTitle(scope?.name);

  if (!scope) return <RecordPlaceholder kind="scope" icon="scope" backLink={backLink} query={scopeQuery} />;

  const scopeId = id ?? '';
  const hasVerifiedTarget = Boolean(targets?.some((target) => target.verified));
  const targetStatus = !targets ? 'Unknown' : hasVerifiedTarget ? 'Verified' : targets.length > 0 ? 'Pending' : 'Missing';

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
        <DisclosurePanel
          title="Targets"
          description="What may be tested. Nothing else is touched."
          defaultOpen={!hasVerifiedTarget}
          state={<StatusPill tone={hasVerifiedTarget ? 'success' : 'warning'}>{targetStatus}</StatusPill>}
        >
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
        </DisclosurePanel>

        {/* Rules of engagement: what must not be tested, how far testing may go,
            and anything specific to aim at. Three decisions, one card. */}
        <DisclosurePanel
          title="Rules of engagement"
          description="What must not be tested, how far testing may go, and anything specific to aim at."
          state={
            <StatusPill tone={boundary.impactTolerance === 'full' ? 'warning' : 'neutral'}>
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
            <StatusPill tone={boundary.complianceFrameworks.length > 0 ? 'success' : 'neutral'}>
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
          error={updateScope.error ? describeError(updateScope.error) : null}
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
