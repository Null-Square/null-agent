export type QuickSuggestion = {
  id: string;
  title: string;
  description: string;
  cta: string;
  to: string;
  priority: number;
};

export type QuickSuggestionContext = {
  hasScope: boolean;
  /** What stands between this scope and its first result. */
  nextStep: { label: string; to: string };
  targetCount: number;
  verifiedTargetCount: number;
  assetsCount: number;
  openRisksCount: number;
  resolvedRisksCount: number;
  criticalCount: number;
  highCount: number;
  activeAutomationsCount: number;
  runnersTotal: number;
  runnersOnline: number;
  activeRunsCount: number;
  canAccessPrivateRunners?: boolean;
  canAccessAutomations?: boolean;
};

type SuggestionRule = {
  id: string;
  when: (ctx: QuickSuggestionContext) => boolean;
  build: (ctx: QuickSuggestionContext) => Omit<QuickSuggestion, 'id'>;
};

const suggestionRules: SuggestionRule[] = [
  {
    id: 'complete_setup',
    when: (ctx) => !ctx.hasScope,
    build: ({ nextStep }) => ({
      title: 'Say what may be tested',
      description: 'Assessments start from a scope: the websites and networks they may touch.',
      cta: nextStep.label,
      to: nextStep.to,
      priority: 100,
    }),
  },
  {
    id: 'verify_target',
    when: (ctx) => ctx.hasScope && (ctx.targetCount === 0 || ctx.verifiedTargetCount === 0),
    build: (ctx) => ({
      title: ctx.targetCount === 0 ? 'Add a target' : 'Verify a target',
      description:
        ctx.targetCount === 0
          ? 'This scope has nothing to test yet.'
          : 'Nothing is tested until you show that you control it.',
      cta: ctx.nextStep.label,
      to: ctx.nextStep.to,
      priority: 90,
    }),
  },
  {
    id: 'runner_offline',
    when: (ctx) => ctx.canAccessPrivateRunners !== false && ctx.runnersTotal > 0 && ctx.runnersOnline === 0,
    build: () => ({
      title: 'Runner offline',
      description: 'What only answers inside its network cannot be tested until it is back.',
      cta: 'Check runners',
      to: '/runners',
      priority: 84,
    }),
  },
  {
    id: 'review_high_risk_findings',
    when: (ctx) => ctx.openRisksCount > 0 && (ctx.criticalCount > 0 || ctx.highCount > 0),
    build: () => ({
      title: 'Look at the most serious risks',
      description: 'Critical or high risks are open.',
      cta: 'Open risks',
      to: '/risks',
      priority: 80,
    }),
  },
  {
    id: 'start_first_assessment',
    when: (ctx) =>
      ctx.hasScope &&
      ctx.verifiedTargetCount > 0 &&
      ctx.assetsCount > 0 &&
      ctx.openRisksCount === 0 &&
      ctx.resolvedRisksCount === 0,
    build: () => ({
      title: 'Test what was found',
      description: 'The assets are known, and no risk has been recorded on them yet.',
      cta: 'Use this objective',
      to:
        '/?prompt=' +
        encodeURIComponent(
          'Run a vulnerability assessment for discovered assets in this scope. Focus on highest-risk services first and report risks with evidence.',
        ),
      priority: 70,
    }),
  },
  {
    id: 'start_discovery_session',
    when: (ctx) => ctx.hasScope && ctx.verifiedTargetCount > 0 && ctx.assetsCount === 0,
    build: () => ({
      title: 'Map what is exposed',
      description: 'The target is verified. Find its hosts and services before testing them.',
      cta: 'Use this objective',
      to:
        '/?prompt=' +
        encodeURIComponent(
          'Discover and map the attack surface for this scope, starting from the verified target and expanding into related subdomains, services, endpoints, and technology fingerprints.',
        ),
      priority: 69,
    }),
  },
  {
    id: 'review_open_findings',
    when: (ctx) => ctx.openRisksCount > 0,
    build: () => ({
      title: 'Look at the open risks',
      description: 'Some risks are not resolved yet.',
      cta: 'Open risks',
      to: '/risks',
      priority: 60,
    }),
  },
  {
    id: 'default_next_step',
    when: (ctx) => ctx.activeRunsCount > 0,
    build: () => ({
      title: 'Follow the running assessment',
      description: 'See how far it is, and whether it is waiting for you.',
      cta: 'Open assessments',
      to: '/runs',
      priority: 10,
    }),
  },
];

export function buildQuickSuggestions(ctx: QuickSuggestionContext, limit = 3): QuickSuggestion[] {
  const deduped: QuickSuggestion[] = [];
  const usedIds = new Set<string>();

  suggestionRules
    .filter((rule) => rule.when(ctx))
    .map((rule) => ({
      id: rule.id,
      ...rule.build(ctx),
    }))
    .sort((a, b) => b.priority - a.priority)
    .forEach((suggestion) => {
      if (usedIds.has(suggestion.id)) return;
      usedIds.add(suggestion.id);
      deduped.push(suggestion);
    });

  return deduped.slice(0, limit);
}
