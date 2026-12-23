import type { StatusTone } from '@null-ai/design-tokens/ui';
import type { Run, RunPhaseSessionEntry, RunPhaseSymbol } from '@/modules/security-ops/types';
import type { WorkerTaskRecord } from '@/types/chat';
import { formatDuration } from './duration';
import { resolveRunSessionId } from './runState';
import { isTerminalRunStatus } from './runStatus';

/** An agent that worked on an assessment. */
export interface RunAgent {
  id: string;
  sessionId: string;
  /** Its role, or the task it was given. */
  name: string;
  /** What it is there for, or what came of its work. */
  note: string;
  phase: string | null;
  state: { label: string; tone: StatusTone };
  isWorking: boolean;
  took: string | null;
  /** What is known of a helper: an agent that a lead gave a part of the work. */
  record: WorkerTaskRecord | null;
}

type AgentRun = Pick<
  Run,
  'status' | 'startedAt' | 'completedAt' | 'sessionId' | 'activeSessionId' | 'plannerSessionId' | 'executorSessionId'
>;

const KINDS: Record<WorkerTaskRecord['workerType'], string> = {
  recon_worker: 'Reconnaissance',
  enumeration_worker: 'Enumeration',
  validator_worker: 'Validation',
  exploit_worker: 'Validation',
  attack_worker: 'Exploitation',
  evidence_worker: 'Evidence',
  report_writer_worker: 'Evidence',
  repo_research_worker: 'Code search',
  compliance_control_worker: 'Compliance check',
};
export const kindOfHelper = (record: WorkerTaskRecord): string => KINDS[record.workerType] ?? 'Part of the work';

const HELPER_STATES: Record<WorkerTaskRecord['status'], RunAgent['state']> = {
  pending: { label: 'Waiting to start', tone: 'neutral' },
  running: { label: 'Running', tone: 'signal' },
  blocked: { label: 'Blocked', tone: 'warning' },
  awaiting_input: { label: 'Needs an answer', tone: 'warning' },
  awaiting_approval: { label: 'Needs approval', tone: 'warning' },
  completed: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};
const LEAD_STATES: Record<string, RunAgent['state']> = {
  completed: HELPER_STATES.completed,
  running: HELPER_STATES.running,
  failed: { label: 'Stopped', tone: 'destructive' },
  cancelled: { label: 'Stopped', tone: 'neutral' },
  skipped: { label: 'Skipped', tone: 'neutral' },
};
const PAUSED: RunAgent['state'] = { label: 'Paused', tone: 'neutral' };

const DUTIES: Record<RunPhaseSymbol, string> = {
  recon: 'Finds hosts, services and addresses',
  enumeration: 'Looks for weak spots in what was found',
  validation: 'Proves each suspicion or rules it out',
  exploitation: 'Shows what an attacker could do with a proven weakness',
  evidence: 'Collects what proves each risk',
  control_assessment: 'Checks each control',
  reporting: 'Writes the report',
  review_mapping: 'Finds out how the code is built',
  review_analysis: 'Looks for weaknesses in the code',
  review_validation: 'Proves each suspicion or rules it out',
  review_reporting: 'Writes the report',
};

const isFinished = (record: WorkerTaskRecord): boolean => isTerminalRunStatus(record.status);
const iso = (time: number | undefined) => (time ? new Date(time).toISOString() : undefined);

/** A helper never outlives or outruns its assessment. */
const helperAgent = (run: AgentRun, record: WorkerTaskRecord, phase: string | null): RunAgent => {
  const isCutOff = !isFinished(record) && isTerminalRunStatus(run.status);
  const isHeld = record.status === 'running' && run.status === 'paused';
  return {
    id: record.taskId,
    sessionId: record.workerSessionId,
    name: record.task,
    note: [kindOfHelper(record), record.summary ?? record.lastError].filter(Boolean).join(': '),
    phase,
    state: isCutOff
      ? { label: 'Ended with the assessment', tone: 'neutral' }
      : isHeld ? PAUSED : HELPER_STATES[record.status],
    isWorking: record.status === 'running' && !isCutOff && !isHeld,
    took: isFinished(record)
      ? formatDuration(iso(record.startedAt ?? record.createdAt), iso(record.completedAt ?? record.lastUpdatedAt))
      : null,
    record,
  };
};

const leadAgent = (
  run: AgentRun,
  sessionId: string,
  work: { status: string; startedAt?: string | null; completedAt?: string | null; label?: string; phase?: RunPhaseSymbol },
): RunAgent => {
  const { status, startedAt, completedAt, label, phase } = work;
  const isHeld = status === 'paused' || (status === 'running' && run.status === 'paused');
  return {
    id: sessionId,
    sessionId,
    name: 'Lead agent',
    note: phase ? DUTIES[phase] : 'Does the work and writes the result',
    phase: label ?? null,
    state: isHeld ? PAUSED : LEAD_STATES[status] ?? HELPER_STATES.pending,
    isWorking: status === 'running' && run.status === 'running',
    took: completedAt ? formatDuration(startedAt, completedAt) : null,
    record: null,
  };
};

/**
 * Everyone who worked on an assessment, in the order of the work: who wrote the plan, then the lead of
 * each phase, each followed by the helpers it started.
 */
export const agentsOfRun = (
  run: AgentRun,
  phases: RunPhaseSessionEntry[],
  helpers: WorkerTaskRecord[],
): RunAgent[] => {
  const leads = phases.flatMap((phase) => (phase.sessionId ? [leadAgent(run, phase.sessionId, phase)] : []));
  const { plannerSessionId } = run;
  const mainSessionId = resolveRunSessionId(run);
  if (leads.length === 0 && mainSessionId && mainSessionId !== plannerSessionId) leads.push(leadAgent(run, mainSessionId, run));

  const isPlanning = Boolean(plannerSessionId) && leads.length === 0;
  const planners = plannerSessionId && !leads.some(({ sessionId }) => sessionId === plannerSessionId)
    ? [{
        ...leadAgent(run, plannerSessionId, { status: isPlanning ? run.status : 'completed' }),
        name: 'Planning agent',
        note: isPlanning ? 'Writes the plan' : 'Wrote the plan',
      }]
    : [];

  const ordered = [...helpers].sort((left, right) => left.createdAt - right.createdAt);
  const helpersOf = (lead: RunAgent) =>
    ordered.filter(({ parentSessionId }) => parentSessionId === lead.sessionId).map((record) => helperAgent(run, record, lead.phase));
  const listed = [...planners, ...leads].flatMap((lead) => [lead, ...helpersOf(lead)]);
  // A phase that began anew forgets its first session, but not what was done in it.
  const others = ordered.filter(({ taskId }) => !listed.some(({ id }) => id === taskId)).map((record) => helperAgent(run, record, null));
  return [...listed, ...others];
};

export interface AgentFact {
  label: string;
  value: string;
  isBad?: boolean;
}

const words = (code: string): string => {
  const text = code.replace(/_/gu, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const count = (used: number | undefined, limit: number | undefined, unit: string): string =>
  limit === undefined ? `${used ?? 0} ${unit}` : `${used ?? 0} of ${limit} ${unit}`;

/** What a helper was allowed to do, and what came of it. Only what is known. */
export const factsOfHelper = (record: WorkerTaskRecord): AgentFact[] => {
  const facts: Array<AgentFact | null> = [];
  const add = (label: string, value: string | null | undefined, isBad = false) => {
    if (value) facts.push({ label, value, ...(isBad ? { isBad } : {}) });
  };

  const search = record.mission?.enumeration;
  if (search) {
    add('Target', search.targetRef);
    add('Looks at', search.surface.refs.join(', '));
    add('Skills', [search.primarySkill, ...search.supportingSkills].map(({ slug }) => slug).join(', '));
  }
  const attack = record.mission?.attack;
  if (attack) {
    add('Goal', attack.objective);
    add('Target', attack.targetRef);
    add('Builds on', attack.validatedFindingIds.join(', '));
  }
  if (search || attack) {
    add('Requests', count(record.targetRequestsUsed, attack?.requestBudget ?? record.budget?.maxTargetRequests, 'used'));
    const seconds = attack?.timeBudgetSeconds ?? record.budget?.maxWallSeconds;
    add('Time limit', seconds === undefined ? null : `${seconds} seconds`);
  }

  const found = record.artifact?.enumeration;
  if (found) {
    add('Found', `${found.leads.length} leads, ${found.negativeResults.length} ruled out`);
    add('Not covered', found.coverage.uncovered.map(({ ref }) => ref).join(', '));
    add('Blocked by', found.blockers.map(({ message }) => message).join(' '), true);
    add('Files', found.artifacts.map(({ path }) => path).join(', '));
  }
  const impact = record.artifact?.attack;
  if (impact) {
    add('Result', words(impact.status), impact.status === 'cleanup_failed');
    add('Proof', impact.proofClaim);
    add('Changed', impact.changedStateSummary);
    add('Evidence', impact.evidenceIds.join(', '));
    const cleanup = impact.cleanup;
    const isLeft = cleanup.status === 'failed' || cleanup.status === 'unknown';
    add('Clean-up', [words(cleanup.status), cleanup.remainingRisk, cleanup.actions.join(' ')].filter(Boolean).join('. '), isLeft);
    add('Evidence of the clean-up', cleanup.evidenceIds.join(', '));
  }

  if (record.artifact?.confidence !== undefined) add('Confidence', `${Math.round(record.artifact.confidence * 100)}%`);
  add('What went wrong', record.lastError, true);
  add('The lead decided', record.attackDisposition?.terminalReason);
  return facts.filter((fact): fact is AgentFact => fact !== null);
};
