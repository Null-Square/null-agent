import { useState } from 'react';
import { RecordTable, StatusPill } from '@null-ai/design-tokens/ui';
import type { RunAgent } from '../../lib/agents';
import { AgentDialog } from './AgentDialog';

/** Everyone who worked on an assessment. Each can be opened to read what it did. */
export function AgentsTab({ agents }: { agents: RunAgent[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = agents.find(({ id }) => id === openId);

  return (
    <>
      <RecordTable
        rows={agents}
        getRowKey={({ id }) => id}
        titleHeader="Agent"
        title={({ name }) => name}
        subtitle={({ note }) => note}
        rowActionLabel={({ name, phase }) => `Show what this agent did: ${name}${phase ? `, ${phase}` : ''}`}
        onRowClick={({ id }) => setOpenId(id)}
        columns={[
          { key: 'phase', header: 'Phase', width: '170px', showOnMobile: true, render: ({ phase }) => phase ?? <span className="max-md:hidden">–</span> },
          { key: 'took', header: 'Took', width: '140px', render: ({ took }) => took ?? '–' },
          {
            key: 'state',
            header: 'Status',
            width: '190px',
            showOnMobile: true,
            render: ({ state }) => <StatusPill tone={state.tone}>{state.label}</StatusPill>,
          },
        ]}
      />
      {open ? <AgentDialog agent={open} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}
