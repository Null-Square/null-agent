import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import SetupWizard from './SetupWizard';
import type { OnboardingProgress } from './types';

/**
 * Setup against a server that keeps what it is told, so these tests see what a person would after
 * a reload or in a second tab. Only the requests are made up; the queries and mutations are real.
 */
const { server, navigate, setActiveScopeId, toastSuccess, toastError, CONNECTED } = vi.hoisted(() => {
  type Target = { id: string; type: string; value: string; verified: boolean; verificationToken: string };
  type Scope = { id: string; name: string; status: string; targets: Target[]; authorized: boolean };
  type Json = Record<string, any>;

  const server = {
    organization: { name: '', operationalContext: 'We run a bank.' } as Json,
    scopes: [] as Scope[],
    preferences: {} as Json,
    model: null as unknown,
    /** Hosts whose proof is published. */
    published: new Set<string>(),
    requests: [] as Array<{ method: string; path: string; body?: Json }>,
    /** Answers instead of the server, for one path. */
    failures: new Map<string, unknown>(),
    ids: 0,

    addTargets(scope: Scope, targets: Json[] = []) {
      for (const { type, value } of targets) {
        server.ids += 1;
        scope.targets.push({
          id: `target-${server.ids}`,
          type,
          value,
          verified: false,
          verificationToken: `token-${server.ids}`,
        });
      }
    },

    answer(method: string, path: string, body: Json = {}): unknown {
      server.requests.push({ method, path, ...(method === 'GET' ? {} : { body }) });
      const failure = server.failures.get(`${method} ${path}`);
      if (failure) throw failure;

      if (path === '/organization') return method === 'PUT' ? Object.assign(server.organization, body) : server.organization;
      if (path === '/profile') {
        if (method === 'PUT') Object.assign(server.preferences, body.preferences);
        return { profile: { user_id: 'owner', preferences: structuredClone(server.preferences) } };
      }
      if (path === '/scopes' && method === 'GET') {
        return server.scopes.map(({ targets, ...scope }) => ({ ...scope, targetCount: targets.length }));
      }
      if (path === '/scopes') {
        server.ids += 1;
        const scope: Scope = { id: `scope-${server.ids}`, name: body.name, status: 'active', targets: [], authorized: false };
        server.addTargets(scope, body.targets);
        server.scopes.push(scope);
        return structuredClone(scope);
      }

      const [, , scopeId, part] = path.split('/');
      const scope = server.scopes.find(({ id }) => id === scopeId);
      if (!scope) throw new Error(`No scope for ${method} ${path}`);
      if (part === 'targets') return structuredClone(scope.targets);
      if (part === 'verify') {
        const target = scope.targets.find(({ id }) => id === body.targetId);
        if (!target) throw new Error('No such target');
        target.verified = server.published.has(target.value);
        return { verified: target.verified, message: target.verified ? 'Verified.' : 'The record is not there yet.' };
      }
      scope.name = body.name ?? scope.name;
      scope.authorized ||= Boolean(body.authorization?.accepted);
      scope.targets = scope.targets.filter(({ id }) => !(body.targets?.remove ?? []).includes(id));
      server.addTargets(scope, body.targets?.add);
      return structuredClone(scope);
    },
  };

  return {
    server,
    navigate: vi.fn(),
    setActiveScopeId: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    CONNECTED: { connection: { method: 'api_key', provider: 'ACME', model: 'acme-1', label: 'Acme One' }, providers: [] },
  };
});

vi.mock('@shared/api', () => {
  const send = (method: string) => async (path: string, body?: Record<string, unknown>) => ({
    data: server.answer(method, path.replace(/^\/app/, ''), body),
  });
  return {
    api: {},
    fetchApi: { get: send('GET'), post: send('POST'), put: send('PUT') },
    authenticatedFetch: async (path: string, init: { method?: string; body?: string } = {}) =>
      server.answer(init.method ?? 'GET', path.replace(/^\/api/, ''), init.body ? JSON.parse(init.body) : undefined),
  };
});

vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

vi.mock('@shared/contexts/ScopeContext', () => ({ useScope: () => ({ setActiveScopeId }) }));

vi.mock('@shared/services/toastService', () => ({ toastService: { success: toastSuccess, error: toastError } }));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: any) => <>{children}</>,
  motion: { section: ({ children }: any) => <section>{children}</section> },
}));

/* The model is the server's: the step reads the connection, and the choices
   that make one are tested on their own. */
vi.mock('@modules/model', async () => {
  const { useQuery, useQueryClient } = await vi.importActual<typeof import('@tanstack/react-query')>(
    '@tanstack/react-query',
  );
  const key = ['model-connection'];
  const fetchModelOverview = async () => server.model;
  return {
    modelConnectionQueryKey: key,
    fetchModelOverview,
    useModelConnectionQuery: () => useQuery({ queryKey: key, queryFn: fetchModelOverview }),
    // Stands in for the three choices: one button that leaves a model connected.
    ModelConnect: ({ returnTo }: { returnTo: string }) => {
      const queryClient = useQueryClient();
      return (
        <div data-testid="model-connect">
          {returnTo}
          <button type="button" onClick={() => queryClient.setQueryData(key, CONNECTED)}>
            Connect test model
          </button>
        </div>
      );
    },
  };
});

const openSetup = async (address = '/setup') => {
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[address]}>
        <SetupWizard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByText('Opening your setup')).toBeNull());
  return view;
};

const button = (name: string) => screen.getByRole('button', { name });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const goOn = async () => {
  await waitFor(() => expect(button('Continue')).toBeEnabled());
  fireEvent.click(button('Continue'));
};

const reachOrganization = async () => {
  await goOn();
  return screen.findByLabelText('Organization name');
};

const reachWebsite = async (website = '') => {
  await reachOrganization();
  type('Organization name', 'Acme');
  await goOn();
  await screen.findByLabelText('Website');
  if (website) type('Website', website);
};

const showInstructions = async () => {
  fireEvent.click(button('Show how to verify it'));
  await screen.findByRole('button', { name: 'Verify target' });
};

const authorize = async () => {
  await goOn();
  fireEvent.click(await screen.findByRole('button', { name: 'I authorize' }));
};

const sent = (method: string, path: RegExp) =>
  server.requests.filter((request) => request.method === method && path.test(request.path)).map(({ body }) => body);

const saved = (overrides: Partial<OnboardingProgress> = {}): OnboardingProgress => ({
  version: 1,
  lastCompletedStep: 1,
  formData: { orgName: 'Acme', targetValue: '', domainVerificationMethod: 'dns_txt' },
  scopeId: null,
  targetId: null,
  updatedAt: '2026-08-11T00:00:00.000Z',
  ...overrides,
});

describe('SetupWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(server, {
      organization: { name: '', operationalContext: 'We run a bank.' },
      scopes: [],
      preferences: {},
      model: CONNECTED,
      published: new Set(),
      requests: [],
      failures: new Map(),
      ids: 0,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('the model', () => {
    it('comes first', async () => {
      await openSetup();

      expect(screen.getByLabelText('Step 1 of 4')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Connect a model' })).toBeInTheDocument();
    });

    it('shows one that is already connected, with a way to change it', async () => {
      await openSetup();

      expect(await screen.findByText('Connected: Acme One')).toBeInTheDocument();
      expect(screen.queryByTestId('model-connect')).toBeNull();
      fireEvent.click(button('Change'));
      expect(screen.getByTestId('model-connect')).toHaveTextContent('/setup');
    });

    it('keeps Continue off until one is connected', async () => {
      server.model = { connection: null, providers: [] };
      await openSetup();

      expect(await screen.findByTestId('model-connect')).toBeInTheDocument();
      expect(button('Continue')).toBeDisabled();
    });

    it('opens again when ChatGPT sends the browser back', async () => {
      server.preferences = { onboardingProgress: saved() };
      await openSetup('/setup?chatgpt=connected');

      expect(screen.getByRole('heading', { name: 'Connect a model' })).toBeInTheDocument();
      expect(await screen.findByTestId('model-connect')).toBeInTheDocument();
    });
  });

  describe('the organization', () => {
    it('asks for its name, and does not go on without one', async () => {
      await openSetup();

      // The field the wizard exists to ask about must not arrive pre-answered.
      expect(await reachOrganization()).toHaveValue('');
      expect(button('Continue')).toBeDisabled();
    });

    it('saves the name and leaves the rest of the organization alone', async () => {
      await openSetup();
      await reachWebsite();

      expect(server.organization).toEqual({ name: 'Acme', operationalContext: 'We run a bank.' });
      expect(screen.getByLabelText('Step 3 of 4')).toBeInTheDocument();
    });

    it('stays when it could not be saved, and says why', async () => {
      server.failures.set('PUT /organization', new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'That name is taken.'));
      await openSetup();
      await reachOrganization();
      type('Organization name', 'Acme');
      await goOn();

      await waitFor(() => expect(toastError).toHaveBeenCalledWith('Could not save your organization', 'That name is taken.'));
      expect(screen.getByLabelText('Organization name')).toHaveValue('Acme');
    });
  });

  describe('the website', () => {
    it('becomes the target of a new scope in one request, however it was typed', async () => {
      await openSetup();
      await reachWebsite('https://Example.COM/login?from=setup');
      await showInstructions();

      expect(sent('POST', /^\/scopes$/)).toEqual([
        { name: 'example.com Website', targets: [{ type: 'domain', value: 'example.com' }] },
      ]);
      expect(screen.getByText('_nullsquare-verify.example.com')).toBeInTheDocument();
    });

    it('goes into a scope that is still empty instead of a second one', async () => {
      server.scopes = [{ id: 'scope-empty', name: 'Old', status: 'active', targets: [], authorized: false }];
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();

      expect(server.scopes).toHaveLength(1);
      expect(server.scopes[0]).toMatchObject({
        id: 'scope-empty',
        name: 'example.com Website',
        targets: [{ value: 'example.com' }],
      });
    });

    it('takes the place of one typed before it', async () => {
      await openSetup();
      await reachWebsite('exmaple.com');
      await showInstructions();
      type('Website', 'example.com');
      await showInstructions();

      expect(server.scopes).toHaveLength(1);
      expect(server.scopes[0]!.targets.map(({ value }) => value)).toEqual(['example.com']);
      expect(screen.getByText(`ns-verify=${server.scopes[0]!.targets[0]!.verificationToken}`)).toBeInTheDocument();
    });

    it('only shows the instructions first: nobody has published anything yet', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();

      expect(sent('POST', /\/verify$/)).toEqual([]);
    });

    it('asks for the same value as a record or as a file', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();
      const value = screen.getByText(/^ns-verify=/).textContent;
      fireEvent.click(within(screen.getByRole('group', { name: /how/i })).getByText(/file/i));

      expect(screen.getByText('https://example.com/.well-known/null-ai-verification.txt')).toBeInTheDocument();
      expect(screen.getByText(/^ns-verify=/).textContent).toBe(value);
    });

    it('looks when asked, then by itself until the proof is there', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();

      vi.useFakeTimers({ shouldAdvanceTime: true });
      fireEvent.click(button('Verify target'));
      expect(await screen.findByText('The record is not there yet.')).toBeInTheDocument();
      expect(screen.getByText('Looking again every few seconds')).toBeInTheDocument();

      server.published.add('example.com');
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(await screen.findByText(/is verified\./)).toBeInTheDocument();
      const looks = sent('POST', /\/verify$/).length;
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(sent('POST', /\/verify$/)).toHaveLength(looks);
      expect(looks).toBe(2);
    });

    it('stops looking for one website when another is typed', async () => {
      await openSetup();
      await reachWebsite('exmaple.com');
      await showInstructions();

      vi.useFakeTimers({ shouldAdvanceTime: true });
      fireEvent.click(button('Verify target'));
      await screen.findByText('Looking again every few seconds');
      type('Website', 'example.com');
      await act(() => vi.advanceTimersByTimeAsync(30_000));

      expect(sent('POST', /\/verify$/)).toHaveLength(1);
      expect(screen.queryByText('The record is not there yet.')).toBeNull();
    });

    it('shows the same instructions after a reload', async () => {
      const first = await openSetup();
      await reachWebsite('example.com');
      await showInstructions();
      const value = screen.getByText(/^ns-verify=/).textContent;
      first.unmount();

      await openSetup();
      expect(screen.getByLabelText('Website')).toHaveValue('example.com');
      expect((await screen.findByText(/^ns-verify=/)).textContent).toBe(value);
    });

    it('says why it could not be added, where the instructions would be', async () => {
      server.failures.set('POST /scopes', new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'That scope exists.'));
      await openSetup();
      await reachWebsite('example.com');
      fireEvent.click(button('Show how to verify it'));

      expect(await screen.findByText('That scope exists.')).toBeInTheDocument();
      expect(button('Show how to verify it')).toBeEnabled();
    });
  });

  describe('the authorization', () => {
    it('finishes setup without a verified website, and says that it still has to be verified', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await authorize();
      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));

      const scope = server.scopes[0]!;
      expect(scope).toMatchObject({ authorized: true, targets: [{ value: 'example.com', verified: false }] });
      expect(sent('POST', /\/verify$/)).toEqual([]);
      expect(setActiveScopeId).toHaveBeenCalledWith(scope.id);
      expect(server.preferences).toMatchObject({
        onboardingCompletedAt: expect.any(String),
        onboardingProgress: { lastCompletedStep: 2, scopeId: scope.id, targetId: scope.targets[0]!.id },
      });
      expect(toastSuccess).toHaveBeenCalledWith('Setup complete', expect.stringMatching(/verify it from the dashboard/i));
    });

    it('is recorded only when the person authorizes', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();
      await goOn();
      await screen.findByRole('button', { name: 'I authorize' });
      expect(server.scopes[0]!.authorized).toBe(false);

      fireEvent.click(button('I authorize'));
      await waitFor(() => expect(server.scopes[0]!.authorized).toBe(true));
    });

    it('stays when it could not be recorded, and says why', async () => {
      await openSetup();
      await reachWebsite('example.com');
      await showInstructions();
      server.failures.set(
        `PUT /scopes/${server.scopes[0]!.id}`,
        new ApiError(ERROR_CODES.VALIDATION_CONSTRAINT_VIOLATED, 'This scope is archived.'),
      );
      await authorize();

      await waitFor(() => expect(toastError).toHaveBeenCalledWith('Could not finish the setup', 'This scope is archived.'));
      expect(server.preferences.onboardingCompletedAt).toBeUndefined();
      expect(navigate).not.toHaveBeenCalled();
      expect(button('I authorize')).toBeEnabled();
    });
  });

  describe('leaving and coming back', () => {
    it('can be put off at any step, and keeps what was typed', async () => {
      await openSetup();
      await reachOrganization();
      type('Organization name', 'Acme');
      fireEvent.click(button('Set up later'));
      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));

      expect(server.preferences).toMatchObject({
        onboardingPostponedAt: expect.any(String),
        onboardingProgress: { lastCompletedStep: 0, formData: { orgName: 'Acme' } },
      });
      expect(server.preferences.onboardingCompletedAt).toBeUndefined();
      expect(server.scopes).toEqual([]);
    });

    it('goes on at the website', async () => {
      server.preferences = { onboardingProgress: saved() };
      await openSetup();

      expect(screen.getByRole('heading', { name: 'Add your website' })).toBeInTheDocument();
    });

    it('asks for a model before it goes on without one', async () => {
      server.model = { connection: null, providers: [] };
      server.preferences = { onboardingProgress: saved() };
      await openSetup();
      expect(screen.getByRole('heading', { name: 'Connect a model' })).toBeInTheDocument();

      fireEvent.click(await screen.findByRole('button', { name: 'Connect test model' }));
      await goOn();
      expect(await screen.findByRole('heading', { name: 'Add your website' })).toBeInTheDocument();
    });

    it('says so when what was saved cannot be read, and tries again', async () => {
      server.failures.set('GET /profile', new ApiError(ERROR_CODES.INTERNAL_UNEXPECTED, 'down'));
      server.preferences = { onboardingProgress: saved() };
      await openSetup();
      expect(screen.getByText('Could not load your setup.')).toBeInTheDocument();

      server.failures.clear();
      fireEvent.click(button('Try again'));
      expect(await screen.findByRole('heading', { name: 'Add your website' })).toBeInTheDocument();
    });
  });
});
