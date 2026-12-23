import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ScopeAccessMaterial } from '@/modules/security-ops/types';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';

import { AccessMaterialEditorModal } from './AccessMaterialEditorModal';

const api = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), error: null as Error | null }));

vi.mock('@/modules/security-ops/api', () => ({
  useCreateScopeAccessMaterialMutation: () => ({ mutate: api.create, isPending: false, error: api.error }),
  useUpdateScopeAccessMaterialMutation: () => ({ mutate: api.update, isPending: false, error: api.error }),
}));

const stored: ScopeAccessMaterial = {
  id: 'material-1',
  scopeId: 'scope-1',
  kind: 'login_credential',
  label: 'editor@example.com',
  username: 'editor@example.com',
  headerName: null,
  notes: 'Editor role',
  appliesToHosts: ['app.example.com'],
  lastUsedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('AccessMaterialEditorModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.error = null;
  });

  it('adds a sign-in once both halves of it are there', () => {
    render(<AccessMaterialEditorModal scopeId="scope-1" kind="login_credential" onClose={vi.fn()} />);
    const add = screen.getByRole('button', { name: 'Add sign-in' });

    type('Username or email', 'tester@example.com');
    expect(add).toBeDisabled();
    type('Password', 'hunter2');
    type(/Only for these hosts/, 'app.example.com, *.example.com');
    fireEvent.click(add);

    expect(api.create).toHaveBeenCalledWith(
      {
        scopeId: 'scope-1',
        input: {
          kind: 'login_credential',
          username: 'tester@example.com',
          password: 'hunter2',
          notes: '',
          appliesToHosts: ['app.example.com', '*.example.com'],
        },
      },
      expect.anything(),
    );
  });

  it('keeps the stored password when none is typed, and can clear the note', () => {
    render(<AccessMaterialEditorModal scopeId="scope-1" kind={stored.kind} material={stored} onClose={vi.fn()} />);

    type(/Notes/, '');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    const { input } = api.update.mock.calls[0]![0];
    expect(input.password).toBeUndefined();
    expect(input).toMatchObject({ username: 'editor@example.com', notes: '' });
  });

  it.each([
    ['bearer_token', 'Token', 'token'],
    ['cookie_session', 'Cookie header', 'cookieHeader'],
  ] as const)('changes the secret of a %s', (kind, label, field) => {
    const material = { ...stored, kind, username: null };
    render(<AccessMaterialEditorModal scopeId="scope-1" kind={kind} material={material} onClose={vi.fn()} />);

    type(label, 'new secret');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(api.update.mock.calls[0]![0].input).toMatchObject({ kind, [field]: 'new secret' });
  });

  it('says why it could not be saved', () => {
    api.error = new ApiError(ERROR_CODES.VALIDATION_INVALID_FORMAT, 'Use a host such as app.example.com.');
    render(<AccessMaterialEditorModal scopeId="scope-1" kind="login_credential" onClose={vi.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Use a host such as app.example.com.');
  });
});
