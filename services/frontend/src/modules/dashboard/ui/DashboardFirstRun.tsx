import type { ReactNode } from 'react';

import { targetName, targetStateOf } from '@/modules/scopes/model/targetState';
import type { ScopeTarget } from '@/modules/security-ops/types';
import { NextStepButton } from '@/modules/security-ops/ui/NextStepButton';
import { Button, CellIcon, type CellIconName } from '@null-ai/design-tokens/ui';

import { DashboardGate } from './DashboardGate';

/**
 * The dashboard before there is a dashboard — three frames of one story.
 *
 * Each replaces the page rather than sitting on it, because until the thing it
 * describes is resolved there are no figures to report and no grade to give.
 * A greeting over a board of empty widgets is eight pieces of furniture in
 * front of the one door.
 *
 * They are ordered by what has to happen first: a target, then verification,
 * then the first assessment, which a person starts. Nothing here may say that
 * something is running unless it is.
 */

const WHAT_ARRIVES: Array<{ icon: CellIconName; title: string; line: string }> = [
  { icon: 'assets', title: 'Assets', line: 'Every host, endpoint and service you expose' },
  { icon: 'findings', title: 'Risks', line: 'What an attacker can actually reach' },
  { icon: 'compliance', title: 'Grade', line: 'One letter for the whole scope, from evidence' },
];

function WhatArrives({ label }: { label: string }) {
  return (
    <div className="border-t border-border pt-8">
      <p className="mb-7 text-center font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="grid gap-x-10 gap-y-8 sm:grid-cols-3">
        {WHAT_ARRIVES.map((item) => (
          <div
            key={item.title}
            className="flex flex-col items-center gap-3 text-center sm:items-start sm:text-left"
          >
            <CellIcon name={item.icon} size={26} className="text-foreground/40" />
            <div>
              <div className="text-sm font-semibold text-foreground">{item.title}</div>
              <div className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {item.line}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * No target, or an unverified one.
 *
 * The target sets at display scale in mono — it is the one piece of real data
 * on the screen, and the thing the reader has to recognise as theirs before
 * anything else makes sense.
 */
export function DashboardVerificationGate({
  target,
  onVerify,
  onChangeTargets,
}: {
  target: ScopeTarget | null;
  onVerify: () => void;
  onChangeTargets: () => void;
}) {
  if (!target) {
    return (
      <DashboardGate
        icon="scope"
        kicker="No target yet"
        headline="Say what may be tested"
        description="Assessments only touch what you list as a target. Start with a website or network you own, or have written permission to test."
        action={<NextStepButton />}
        footer={<WhatArrives label="What this page becomes" />}
      />
    );
  }

  const name = targetName(target);
  const { next, detail } = targetStateOf(target);

  return (
    <DashboardGate
      icon="website-watch"
      kicker="Verification required"
      headline={
        <span className="break-all font-mono tracking-[-0.02em]" title={name}>
          {name}
        </span>
      }
      description={
        next
          ? 'Nothing is tested until you show that you control this target. It takes one DNS record or one small file, and then you can start the first assessment.'
          : `Nobody can show control of a whole range of public addresses. ${detail}.`
      }
      action={
        next ? (
          <Button aria-label={`Verify target ${name}`} onClick={onVerify}>
            Verify this target
          </Button>
        ) : (
          <Button onClick={onChangeTargets}>Change the targets</Button>
        )
      }
      footer={<WhatArrives label="What assessments put here" />}
    />
  );
}

/** Verified, with nothing to report yet: ready to start, or on its way. */
export function DashboardFirstRun({
  target,
  running,
  onStart,
  onWatch,
}: {
  target: ScopeTarget;
  running: boolean;
  onStart: () => void;
  onWatch: () => void;
}) {
  const name: ReactNode = <span className="font-mono font-bold text-foreground">{targetName(target)}</span>;

  if (running) {
    return (
      <DashboardGate
        icon="pentest"
        kicker="Assessment running"
        tone="live"
        headline="Mapping your surface"
        description={
          <>
            The first assessment of {name} is on its way. It maps what is exposed before it tests any of it, and results
            land here as they are found.
          </>
        }
        action={<Button onClick={onWatch}>Watch it work</Button>}
        footer={<WhatArrives label="What lands here first" />}
      />
    );
  }

  return (
    <DashboardGate
      icon="pentest"
      kicker="Ready to test"
      headline="Nothing tested yet"
      description={
        <>
          {name} is verified. The first assessment maps what it exposes and then tests it, and this page fills in with
          the results.
        </>
      }
      action={<Button onClick={onStart}>Start the first assessment</Button>}
      footer={<WhatArrives label="What assessments put here" />}
    />
  );
}
