import type { RiskListItem, RiskState } from '@/modules/security-ops/types';
import type { AppPaths } from '@shared/contexts/AppPathContext';

/**
 * The one lifecycle, in the customer's words.
 *
 * The database has a single `state` now; these are its labels. Shared so the
 * Risks list and the Risk detail cannot drift into naming the same state two
 * different things, which is the drift the canonical work exists to end.
 */
export const RISK_STATE_LABELS: Record<RiskState, string> = {
  potential: 'Potential',
  verifying: 'Verifying',
  confirmed: 'Confirmed',
  not_reproduced: 'Not reproduced',
  dismissed: 'Dismissed',
  resolved: 'Resolved',
  accepted: 'Accepted',
};

const OPEN_STATES: ReadonlySet<RiskState> = new Set(['potential', 'verifying', 'confirmed', 'not_reproduced']);

/** Whether a risk still asks for something. Nobody has fixed, accepted or dismissed it yet. */
export const isOpenRisk = ({ state }: Pick<RiskListItem, 'state'>): boolean => OPEN_STATES.has(state);

/** The page of a row in the risk list. A known weakness that no risk was made of has a page of its own. */
export const riskPath = (
  paths: Pick<AppPaths, 'exposureDetail' | 'findingDetail'>,
  { id, recordKind }: Pick<RiskListItem, 'id' | 'recordKind'>,
): string => (recordKind === 'exposure' ? paths.exposureDetail(id) : paths.findingDetail(id));

export const riskStateLabel = (state: RiskState): string => RISK_STATE_LABELS[state] ?? state;
