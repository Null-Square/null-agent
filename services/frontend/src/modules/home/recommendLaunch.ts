interface Launch {
  title: string;
  description: string;
  /** What the agent is asked to do. */
  goal: string;
}

const pick = (assetsCount: number, hasRisks: boolean): Launch => {
  if (assetsCount === 0) {
    return {
      title: 'Map the attack surface',
      description: 'Finds the hosts and services of this scope before testing them.',
      goal: 'Discover and map the attack surface for this scope, starting from the verified target and expanding into related subdomains, services, endpoints, and technology fingerprints.',
    };
  }
  if (!hasRisks) {
    return {
      title: 'Test what was found',
      description: 'The assets are known, and no risk has been recorded on them yet.',
      goal: 'Run a vulnerability assessment for discovered assets in this scope. Focus on highest-risk services first and report risks with evidence.',
    };
  }
  return {
    title: 'Start the next assessment',
    description: 'Null AI picks what is worth testing next, from what it already knows about this scope.',
    goal: 'Determine and plan the next highest-value assessment for this scope using current inventory, risks, prior run digests, approach blockers, and coverage notes. Prefer productive untried work before asking the operator for more input.',
  };
};

/** What Home offers to start when nobody wrote an objective: find first, then test, then go deeper. */
export const recommendLaunch = ({ scopeName, assetsCount, hasRisks }: {
  scopeName: string;
  assetsCount: number;
  hasRisks: boolean;
}): Launch => {
  const launch = pick(assetsCount, hasRisks);
  return { ...launch, goal: `Scope: ${scopeName}\n${launch.goal}` };
};
