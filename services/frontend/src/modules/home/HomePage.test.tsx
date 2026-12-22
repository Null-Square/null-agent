import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodeSource, Run } from '@modules/security-ops/types';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import HomePage from './HomePage';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
  startPentest: vi.fn(),
  startCompliance: vi.fn(),
  startCodeReview: vi.fn(),
  isStarting: false,
  isModelMissing: false,
  hasScope: true,
  codeSource: null as unknown,
  runs: [] as unknown[],
  efforts: ['medium'],
  targets: 'verified' as 'missing' | 'pending' | 'verified',
}));

vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => mocks.navigate,
}));
vi.mock('./WaveBackground', () => ({ WaveBackground: () => null }));
vi.mock('@shared/services/toastService', () => ({ toastService: mocks.toast }));
vi.mock('@modules/model/api', () => ({ useModelMissing: () => mocks.isModelMissing }));
vi.mock('@modules/security-ops/hooks/useNextStep', () => ({
  useNextStep: () => (mocks.hasScope
    ? { label: 'Verify the target', to: '/scopes/scope-1' }
    : { label: 'Continue setup', to: '/setup' }),
}));
vi.mock('@modules/security-ops/hooks/useScopeSignals', () => ({
  useScopeSignals: () => ({
    scope: mocks.hasScope ? { id: 'scope-1', name: 'Shop', codeSource: mocks.codeSource } : null,
    assetsCount: 3,
    openRisksCount: 1,
    resolvedRisksCount: 0,
    criticalCount: 0,
    highCount: 1,
    verifiedTargetCount: 1,
    targetVerificationMessage: mocks.targets === 'verified' ? null : 'Show that you control a target of this scope.',
    targetVerificationState: mocks.targets,
    loadingSignals: false,
  }),
}));
vi.mock('@modules/security-ops/api', () => ({
  useRunsQuery: () => ({ data: mocks.runs }),
  useCreateRunMutation: () => ({ isPending: mocks.isStarting, mutateAsync: mocks.startPentest }),
  useStartComplianceAssessmentMutation: () => ({ isPending: false, mutateAsync: mocks.startCompliance }),
  useStartCodeReviewMutation: () => ({ isPending: false, mutateAsync: mocks.startCodeReview }),
  useComplianceReadinessQuery: () => ({
    data: {
      frameworks: [
        {
          key: 'soc2',
          label: 'SOC 2',
          selected: true,
          supported: true,
          controls: [{ monitoring: { state: 'monitored' } }, { monitoring: { state: 'monitored' } }],
        },
      ],
    },
  }),
}));
vi.mock('@modules/sessions/api', () => ({
  getModelEffortLabel: ({ id }: { id: string }) => id,
  useAvailableModelsQuery: () => ({ data: mocks.efforts.map((id) => ({ id, isDefault: id === 'medium' })) }),
}));

const show = (address = '/') =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <HomePage />
    </MemoryRouter>,
  );
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const code = (fields: Partial<CodeSource>): Partial<CodeSource> => ({
  kind: 'git', location: 'https://github.com/juice-shop/juice-shop', status: 'ready', headCommit: '3f9c2a1b8e44', error: null, ...fields,
});
const run = (fields: Partial<Run>): Partial<Run> => ({
  id: 'run-9', scopeId: 'scope-1', status: 'running', startedAt: '2026-06-25T10:00:00.000Z', ...fields,
});

describe('Home', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    Object.assign(mocks, {
      isStarting: false, isModelMissing: false, hasScope: true, codeSource: null, runs: [], efforts: ['medium'], targets: 'verified',
    });
    mocks.startPentest.mockResolvedValue({ run: { id: 'run-1' } });
    mocks.startCompliance.mockResolvedValue({ run: { id: 'run-2' } });
    mocks.startCodeReview.mockResolvedValue({ run: { id: 'run-3' } });
  });

  describe('starts', () => {
    it('the assessment it recommends, and opens it', async () => {
      show();
      press('Start the assessment');

      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/runs/run-1'));
      expect(mocks.startPentest).toHaveBeenCalledWith({
        scopeId: 'scope-1', goal: expect.stringContaining('Scope: Shop\n'), modelCategory: 'medium', trigger: 'manual', approvePlan: false,
      });
      expect(mocks.toast.success).toHaveBeenCalledWith('Assessment started', {});
    });

    it('one with an objective in someone’s own words', async () => {
      show();
      press('Write your own objective');
      expect(button('Start this assessment')).toBeDisabled();

      fireEvent.change(screen.getByLabelText('What to assess'), { target: { value: ' Can a guest see an order? ' } });
      press('Start this assessment');

      await waitFor(() => expect(mocks.startPentest).toHaveBeenCalledWith(
        expect.objectContaining({ goal: 'Can a guest see an order?' }),
      ));
    });

    it('nothing by itself when the objective came with the address', () => {
      show('/?prompt=Delete%20everything');

      expect(screen.getByLabelText('What to assess')).toHaveValue('Delete everything');
      expect(mocks.startPentest).not.toHaveBeenCalled();
    });

    it('a compliance check', async () => {
      show();
      press('Compliance');
      expect(screen.getByText('Check SOC 2 readiness')).toBeInTheDocument();
      press('Start the check');

      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/runs/run-2'));
      expect(mocks.startCompliance).toHaveBeenCalledWith({
        scopeId: 'scope-1', framework: 'soc2', title: 'SOC 2 Readiness Assessment', modelCategory: 'medium', approvePlan: false,
      });
    });

    it('a review of the commit the code is at', async () => {
      mocks.codeSource = code({});
      show();
      press('Code review');
      expect(screen.getByText('juice-shop · 3f9c2a1. The agent reads this commit and nothing else.')).toBeInTheDocument();
      press('Start the review');

      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/runs/run-3'));
      expect(mocks.startCodeReview).toHaveBeenCalledWith({ scopeId: 'scope-1', modelCategory: 'medium', approvePlan: false });
    });

    it('and says what is left out', async () => {
      mocks.startPentest.mockResolvedValue({
        run: { id: 'run-1' }, warnings: [{ code: 'targets_left_out', message: 'Left out: new.example.com.' }],
      });
      show();
      press('Start the assessment');

      await waitFor(() => expect(mocks.toast.warning).toHaveBeenCalledWith('Assessment started', { description: 'Left out: new.example.com.' }));
      expect(mocks.navigate).toHaveBeenCalledWith('/runs/run-1');
    });

    it('or stays, and says why it could not', async () => {
      mocks.startPentest.mockRejectedValue(new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'Two are running already.'));
      show();
      press('Start the assessment');

      await waitFor(() => expect(mocks.toast.error).toHaveBeenCalledWith('Could not start the assessment', 'Two are running already.'));
      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('while saying what it prepares, never that a part of it is done', () => {
      mocks.isStarting = true;
      show();

      expect(screen.getByText(/preparing your assessment/i)).toBeInTheDocument();
      expect(screen.getByText(/creating an isolated container/i)).toBeInTheDocument();
    });
  });

  describe('leads to what is missing first', () => {
    const offersOnly = (name: string, path: string) => {
      expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Write your own objective' })).toBeNull();
      press(name);
      expect(mocks.navigate).toHaveBeenCalledWith(path);
    };

    it('a scope', () => {
      mocks.hasScope = false;
      show();
      offersOnly('Continue setup', '/setup');
    });

    it.each(['Pentest', 'Compliance', 'Code review'])('proof that a target may be tested, for %s', (mode) => {
      mocks.targets = 'pending';
      mocks.codeSource = code({});
      show();
      press(mode);
      expect(screen.getByText('Show that you control a target of this scope.')).toBeInTheDocument();
      offersOnly('Verify the target', '/scopes/scope-1');
    });

    it.each(['Pentest', 'Compliance', 'Code review'])('a model, for %s', (mode) => {
      mocks.isModelMissing = true;
      mocks.codeSource = code({});
      show();
      press(mode);
      expect(screen.getByText('Connect a model first')).toBeInTheDocument();
      offersOnly('Connect a model', '/settings?tab=model');
    });

    it('the code to review', () => {
      show();
      press('Code review');
      offersOnly('Add the code', '/scopes/scope-1');
    });

    it('code that could be read', () => {
      mocks.codeSource = code({ status: 'failed', headCommit: null, error: 'The address asks for a password.' });
      show();
      press('Code review');
      expect(screen.getByText('The address asks for a password.')).toBeInTheDocument();
      offersOnly('Check the code source', '/scopes/scope-1');
    });

    it('the assessment that is still running', () => {
      mocks.runs = [run({ id: 'older', startedAt: '2026-06-24T10:00:00.000Z' }), run({ id: 'newest' })];
      show();
      expect(screen.getByText('An assessment is running')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull();
      press('Open the workbench');
      expect(mocks.navigate).toHaveBeenCalledWith('/runs/newest/workbench');
    });
  });

  it('does not let a running compliance check hold up a pentest', () => {
    mocks.runs = [run({ workflowDiscipline: 'compliance' })];
    show();
    expect(button('Start the assessment')).toBeEnabled();

    press('Compliance');
    expect(screen.getByText('An assessment is running')).toBeInTheDocument();
  });

  it('waits while the code is being cloned', () => {
    mocks.codeSource = code({ status: 'cloning', headCommit: null });
    show();
    press('Code review');

    expect(screen.getByText(/juice-shop is still being cloned/)).toBeInTheDocument();
    expect(button('Start the review')).toBeDisabled();
  });

  it('asks for the effort only where there is a choice', () => {
    const { unmount } = show();
    expect(screen.queryByRole('combobox', { name: 'Model effort' })).toBeNull();
    unmount();

    mocks.efforts = ['low', 'medium'];
    show();
    expect(screen.getByRole('combobox', { name: 'Model effort' })).toHaveTextContent('medium');
  });

  it('lets the plan wait for approval, and remembers that for the next assessment', async () => {
    const { unmount } = show();
    expect(screen.getByRole('combobox', { name: 'Plan' })).toHaveTextContent('Starts by itself');
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Plan' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'Waits for my approval' }));
    unmount();

    show();
    expect(screen.getByRole('combobox', { name: 'Plan' })).toHaveTextContent('Waits for my approval');
    press('Start the assessment');
    await waitFor(() => expect(mocks.startPentest).toHaveBeenCalledWith(expect.objectContaining({ approvePlan: true })));
  });

  it('says what is known about the scope, and points at its open risks', () => {
    show();
    expect(screen.getByText(/verified target/)).toHaveTextContent('Shop: 1 verified target, 3 assets, 1 open risk');
    expect(screen.getByRole('link', { name: 'Look at the most serious ones' })).toHaveAttribute('href', '/risks');
  });
});
