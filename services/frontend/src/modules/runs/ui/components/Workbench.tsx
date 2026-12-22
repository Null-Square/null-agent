import { useState, type ReactNode } from 'react';
import { AgentWorkbench, Button, cn, StatusPill, StatusTabs, type StatusTone } from '@null-ai/design-tokens/ui';
import type { Run, RunPhaseDisplayStatus } from '@/modules/security-ops/types';
import { ChangeRequest, ChatComposer, ChatStreamTerminal } from '@modules/chat';
import { useAIChat } from '@modules/chat/model/AIChatContext';
import { SessionControl, useSessionDetailsQuery } from '@modules/sessions';
import { PHASE_STATES } from '../../lib/phaseStates';
import { standingOf } from '../../lib/runStanding';
import { isTerminalRunStatus } from '../../lib/runStatus';
import type { WorkbenchStep } from '../../lib/workbenchSteps';
import { AgentConsole } from './AgentConsole';
import { AgentTranscript } from './AgentTranscript';
import { PlanPanel } from './PlanPanel';
import { RunStandingPills } from './RunStandingPills';

const TONES: Record<RunPhaseDisplayStatus, StatusTone> = {
  completed: 'success',
  running: 'signal',
  failed: 'destructive',
  skipped: 'neutral',
  pending: 'neutral',
};

/** One line under the header: what the reader looks at, or what the agent waits for. */
function Notice({ title, text, action }: { title?: string; text: string; action?: ReactNode }) {
  return (
    <div role="status" className="flex flex-none flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border px-4 py-2.5 text-[13.5px] sm:px-6">
      <p className="min-w-0 max-w-[110ch] text-muted-foreground">
        {title ? <strong className="mr-2 font-semibold text-foreground">{title}.</strong> : null}
        {text}
      </p>
      {action}
    </div>
  );
}

interface WorkbenchProps {
  run: Run;
  steps: WorkbenchStep[];
  /** The part of the assessment that is shown. */
  sessionId: string;
  /** The part the agent works on, or worked on last. */
  currentSessionId: string | undefined;
  backLink: ReactNode;
  onSelect: (sessionId: string) => void;
  onReadPlan: () => void;
}

/** An assessment as its agents work on it. Expects the conversation of the shown agent around it. */
export function Workbench({ run, steps, sessionId, currentSessionId, backLink, onSelect, onReadPlan }: WorkbenchProps) {
  const chat = useAIChat();
  const { data: session } = useSessionDetailsQuery(sessionId);
  const [sendError, setSendError] = useState<unknown>(null);

  const isCurrent = sessionId === currentSessionId;
  const isTerminal = isTerminalRunStatus(run.status);
  const isLive = isCurrent && !isTerminal;
  const step = steps.find((entry) => entry.sessionId === sessionId);
  const currentStep = steps.find((entry) => entry.sessionId === currentSessionId);
  const standing = standingOf(run, session);
  const { presentation, notice } = standing;
  const canWrite = isLive && standing.canBeSteered && (presentation.kind === 'stopped' || presentation.needsUser);

  const send = async (text: string) => {
    setSendError(null);
    try {
      await chat.sendPrompt(text);
    } catch (error) {
      setSendError(error);
      throw error;
    }
  };

  const usage = chat.config?.usage;
  const contextUsed = usage?.contextWindow && usage.tokensUsed !== undefined
    ? Math.min(100, Math.round((usage.tokensUsed / usage.contextWindow) * 100))
    : null;

  return (
    <AgentWorkbench
      backLink={backLink}
      title={run.title || 'Untitled assessment'}
      status={
        isCurrent || !step
          ? <RunStandingPills run={run} standing={standing} />
          : <StatusPill tone={TONES[step.status]}>{PHASE_STATES[step.status].label}</StatusPill>
      }
      meta={
        <>
          <span>{run.executionTarget === 'scope_runner' ? `On ${run.runnerName ?? 'a private runner'}` : 'On this computer'}</span>
          {isLive && contextUsed !== null ? (
            <span title="How much of what the model can keep in mind is in use">Memory {contextUsed}% full</span>
          ) : null}
        </>
      }
      actions={isLive && standing.canBeSteered ? <SessionControl size="sm" sessionId={sessionId} state={standing.state} /> : null}
      phases={
        steps.length > 0 ? (
          <StatusTabs
            className="flex-none px-1 sm:px-2"
            tone="bone"
            aria-label="Phases"
            items={steps.map(({ id, label, status, sessionId: agentId }) => ({
              value: id,
              label,
              disabled: !agentId,
              icon: (
                <span
                  role="img"
                  aria-label={PHASE_STATES[status].label}
                  title={PHASE_STATES[status].label}
                  className={cn('h-[7px] w-[7px]', PHASE_STATES[status].colour, status === 'running' && run.status === 'running' && 'ns-blink')}
                />
              ),
            }))}
            value={step?.id ?? ''}
            onChange={(id) => {
              const chosen = steps.find((entry) => entry.id === id)?.sessionId;
              if (chosen) onSelect(chosen);
            }}
          />
        ) : null
      }
      notice={
        !isCurrent && !isTerminal && currentSessionId ? (
          <Notice
            text={
              step && step.phase === currentStep?.phase
                ? 'This attempt at the phase is over. Another agent works on it now.'
                : 'The agent of this phase is done. The assessment has moved on.'
            }
            action={
              <Button variant="outline" size="sm" onClick={() => onSelect(currentSessionId)}>
                {currentStep ? `Go to ${currentStep.label}` : 'Go to the agent at work'}
              </Button>
            }
          />
        ) : standing.isAwaitingApproval ? (
          <Notice
            title="The plan waits for approval"
            text="Nothing is tested before somebody has approved it."
            action={<Button variant="outline" size="sm" onClick={onReadPlan}>Read the plan</Button>}
          />
        ) : notice ? <Notice title={notice.title} text={notice.text} /> : null
      }
      conversation={
        <>
          <div className="min-h-0 flex-1">
            <ChatStreamTerminal
              emptyStateDescription={isLive ? 'What the agent writes appears here.' : 'This agent left no messages behind.'}
            />
          </div>
          {isLive && (chat.pendingApproval || canWrite) ? (
            <div className="flex-none px-5 pb-4">
              <div className="mx-auto w-full max-w-4xl space-y-3">
                {chat.pendingApproval ? (
                  <ChangeRequest
                    key={chat.pendingApproval.actionId}
                    asker="agent"
                    request={chat.pendingApproval}
                    onApprove={chat.approvePendingAction}
                    onDeny={chat.denyPendingAction}
                  />
                ) : null}
                {canWrite ? (
                  <ChatComposer
                    scopeId={run.scopeId}
                    placeholder="Write to the agent. It then goes on with what you wrote in mind."
                    onSend={send}
                    error={sendError}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      }
      console={
        isLive ? (
          <AgentConsole />
        ) : (
          <div className="custom-scrollbar h-full overflow-y-auto px-5 py-4">
            <AgentTranscript sessionId={sessionId} isWorking={false} only="steps" />
          </div>
        )
      }
      plan={<PlanPanel isOver={!isLive} />}
    />
  );
}
