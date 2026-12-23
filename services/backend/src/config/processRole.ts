/**
 * What one Null AI process does.
 *
 * One process serves the app and does the work behind it: assessments, automations, clean-up. That is
 * what an install needs, so it is also what an environment that says nothing gets. The two variables
 * exist for splitting them: `APP_ROLE=api` (or `ENABLE_WORKERS=false`) leaves only the HTTP side, for a
 * second process beside one that works.
 *
 * Every reader asks here. The Docker install once set `ENABLE_WORKERS` and not `APP_ROLE`, each file
 * read the pair its own way, and assessments were accepted and then never ran.
 */
export type AppRole = 'api' | 'worker';

export interface ProcessRole {
  appRole: AppRole;
  enableWorkers: boolean;
}

export const resolveProcessRole = (env: {
  APP_ROLE?: AppRole;
  ENABLE_WORKERS?: boolean;
}): ProcessRole => {
  const enableWorkers = env.ENABLE_WORKERS ?? env.APP_ROLE !== 'api';
  return { appRole: env.APP_ROLE ?? (enableWorkers ? 'worker' : 'api'), enableWorkers };
};
