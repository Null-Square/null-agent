import { cn, DetailSection, Modal, ModalContent, StatusPill } from '@null-ai/design-tokens/ui';
import { Markdown } from '@shared/ui/Markdown';
import { factsOfHelper, kindOfHelper, type RunAgent } from '../../lib/agents';
import { AgentTranscript } from './AgentTranscript';

/** One agent: what it was asked, what came of it and what it did. */
export function AgentDialog({ agent, onClose }: { agent: RunAgent; onClose: () => void }) {
  const { record, phase, state, took } = agent;
  const facts = record ? factsOfHelper(record) : [];
  const result = record?.artifact?.summary ?? record?.summary;
  const title = record ? `Helper: ${kindOfHelper(record)}` : phase ? `${agent.name}: ${phase}` : agent.name;

  return (
    <Modal isOpen onClose={onClose} title={title} size="xl">
      <ModalContent className="space-y-8">
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <StatusPill tone={state.tone}>{state.label}</StatusPill>
            {took ? <span className="text-sm text-muted-foreground">Took {took}</span> : null}
          </div>
          {record ? (
            <p className="mt-3 max-w-[80ch] whitespace-pre-wrap break-words text-[15px] text-foreground">{record.task}</p>
          ) : null}
          {record?.reason ? (
            <p className="mt-2 max-w-[80ch] text-sm leading-relaxed text-muted-foreground">{record.reason}</p>
          ) : null}
        </div>
        {result ? <DetailSection label="What it reported"><Markdown text={result} /></DetailSection> : null}
        {facts.length > 0 ? (
          <DetailSection label="Limits and results">
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[170px_minmax(0,1fr)]">
              {facts.map(({ label, value, isBad }) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className={cn('break-words', isBad ? 'text-destructive' : 'text-foreground')}>{value}</dd>
                </div>
              ))}
            </dl>
          </DetailSection>
        ) : null}
        <DetailSection label="What it did"><AgentTranscript sessionId={agent.sessionId} isWorking={agent.isWorking} /></DetailSection>
      </ModalContent>
    </Modal>
  );
}
