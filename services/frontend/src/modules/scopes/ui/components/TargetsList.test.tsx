import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import TargetsList from './TargetsList';

vi.mock('@/modules/security-ops/api', () => ({}));
vi.mock('./AddTargetModal', () => ({ default: () => null }));
vi.mock('./TargetVerificationModal', () => ({
  default: ({ target }: { target: { value: string } | null }) => (target ? <p>Verifying {target.value}</p> : null),
}));

// The design system is NOT mocked: TargetsList is composition over the shared
// list kit, so these tests render the real RecordTable and StatusPill.

const target = {
  id: 'target-1',
  type: 'domain',
  value: 'example.com',
  verified: false,
  verificationMethod: 'dns_txt',
  verifiedAt: null,
  proofDomain: null,
  proofMissingSince: null,
};
const verified = { ...target, verified: true, verifiedAt: '2026-08-01T00:00:00.000Z' };

const renderList = (targets: object[], props: Partial<ComponentProps<typeof TargetsList>> = {}) => {
  const actions = { onAdd: vi.fn(), onRemove: vi.fn(), onRestore: vi.fn() };
  render(
    <TargetsList targets={targets as never} removedTargets={[]} scopeId="scope-1" canManage {...actions} {...props} />,
  );
  return actions;
};

describe('TargetsList', () => {
  it('says what a target is while there is none', () => {
    renderList([]);

    expect(screen.getByRole('button', { name: 'Add target' })).toBeInTheDocument();
    expect(screen.getByText('Nothing can be tested yet.')).toBeInTheDocument();
    expect(screen.getByText(/a domain, a public address or a private network/i)).toBeInTheDocument();
  });

  it('says how many targets are not tested, and leads to verifying them', () => {
    renderList([verified, { ...target, id: 'target-2', value: 'other.example.com' }]);

    expect(screen.getByText('1 of 2 not verified. Only verified targets are tested.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verify: other.example.com' }));
    expect(screen.getByText('Verifying other.example.com')).toBeInTheDocument();
  });

  it('says when everything is ready', () => {
    renderList([verified]);

    expect(screen.getByText('Verified and ready to test.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^verify/i })).toBeNull();
  });

  it('offers no way to verify a public range', () => {
    renderList([{ ...target, type: 'cidr', value: '203.0.113.0/24', verificationMethod: 'manual_review' }]);

    // RecordTable renders a mobile and a desktop cell, so the pill appears twice.
    expect(screen.getAllByText('Cannot be verified').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /verify/i })).toBeNull();
    expect(screen.queryByText(/admin/i)).toBeNull();
  });

  it('shows one address as an address', () => {
    renderList([{ ...target, type: 'cidr', value: '203.0.113.7/32', verificationMethod: 'http_well_known' }]);

    expect(screen.getByText('203.0.113.7')).toBeInTheDocument();
    expect(screen.queryByText('203.0.113.7/32')).toBeNull();
  });

  /* Removing stages a change rather than issuing a request, so the whole
     boundary change is visible before it is confirmed once. */
  it('stages a removal instead of writing it', () => {
    const { onRemove } = renderList([target]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove: example.com' }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'target-1' }));
  });

  it('keeps a staged removal visible and reversible', () => {
    const { onRestore } = renderList([], { removedTargets: [{ ...target, value: 'old.example.com' }] as never });

    expect(screen.getByText('old.example.com')).toBeInTheDocument();
    expect(screen.getByText('Removed on save')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo: old.example.com' }));
    expect(onRestore).toHaveBeenCalledWith('target-1');
  });

  it('marks a target that is not saved yet', () => {
    renderList([{ key: 'pending-1', type: 'domain', value: 'new.example.com', pending: true }]);

    expect(screen.getAllByText('Unsaved').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Added when you save').length).toBeGreaterThan(0);
    expect(screen.getByText('Save the scope to add these targets.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard: new.example.com' })).toBeInTheDocument();
  });

  it('offers nothing to change to someone who may only read', () => {
    renderList([target], { canManage: false });

    expect(screen.getByText('Read only')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
