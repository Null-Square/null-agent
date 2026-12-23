import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AddTargetModal from './AddTargetModal';

const openWith = (existingTargets: Array<{ type: string; value: string; verified?: boolean; verificationMethod?: string }> = []) => {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  render(<AddTargetModal open existingTargets={existingTargets} onAdd={onAdd} onClose={onClose} />);
  return {
    onAdd,
    onClose,
    type: (value: string) =>
      fireEvent.change(screen.getByLabelText('Domain or IP address'), { target: { value } }),
    submit: () => fireEvent.click(screen.getByRole('button', { name: 'Add target' })),
  };
};

const root = { type: 'domain', value: 'example.com', verified: true, verificationMethod: 'dns_txt' };

describe('AddTargetModal', () => {
  it('has nothing to add until something is typed', () => {
    openWith();
    expect(screen.getByRole('button', { name: 'Add target' })).toBeDisabled();
  });

  /* The modal stages, it does not write. The statement belongs to the page's
     Save, which is the one place the boundary actually changes. */
  it('says what it adds and what comes next, then hands it over', () => {
    const { type, submit, onAdd, onClose } = openWith();
    type('https://www.Example.com/shop');

    expect(screen.getByRole('status')).toHaveTextContent('This adds example.com. You verify it after saving');
    submit();
    expect(onAdd).toHaveBeenCalledWith({ type: 'domain', value: 'example.com' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/I confirm that my organization owns/i)).toBeNull();
  });

  it('reads a short name as a subdomain of the domain the scope holds', () => {
    const { type, submit, onAdd } = openWith([root]);

    expect(screen.getByText(/give another domain a scope of its own/i)).toBeInTheDocument();
    type('api');
    expect(screen.getByRole('status')).toHaveTextContent('This adds api.example.com. The DNS record of example.com covers it');
    submit();
    expect(onAdd).toHaveBeenCalledWith({ type: 'domain', value: 'api.example.com' });
  });

  it.each([
    ['shop.example.com', [{ ...root, value: 'app.example.com' }]],
    ['example.com', [{ ...root, value: 'app.example.com' }]],
    ['v2.api.example.com', [root]],
  ])('takes %s as it is written', (typed, existing) => {
    const { type, submit, onAdd } = openWith(existing);
    type(typed);
    submit();

    expect(onAdd).toHaveBeenCalledWith({ type: 'domain', value: typed });
  });

  it('does not turn another domain into a subdomain', () => {
    const { type, submit, onAdd } = openWith([root]);
    type('other.org');
    expect(screen.queryByRole('status')).toBeNull();

    submit();
    expect(screen.getByRole('alert')).toHaveTextContent('other.org is not part of example.com. Give it a scope of its own');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('does not claim that a file on the site covers its subdomains', () => {
    const { type } = openWith([{ ...root, verificationMethod: 'http_well_known' }]);
    type('api');

    expect(screen.getByRole('status')).toHaveTextContent('You verify it after saving');
  });

  it('takes a private network, and says how to open the way to it', () => {
    const { type, submit, onAdd } = openWith();
    type('192.168.1.0/24');

    expect(screen.getByRole('status')).toHaveTextContent(/needs no proof.*NULL_AI_PRIVATE_NETWORKS in the \.env file.*docker compose up -d/);
    submit();
    expect(onAdd).toHaveBeenCalledWith({ type: 'cidr', value: '192.168.1.0/24' });
  });

  it('takes one public address', () => {
    const { type, submit, onAdd } = openWith();
    type('203.0.113.7');

    expect(screen.getByRole('status')).toHaveTextContent('with a file the address serves');
    submit();
    expect(onAdd).toHaveBeenCalledWith({ type: 'cidr', value: '203.0.113.7' });
  });

  it.each([
    ['203.0.113.0/24', /whole range of public addresses/i],
    ['169.254.169.254', /reserved for special use/i],
    ['10.0.0', /not a complete IPv4 address/i],
    ['not a domain!', /enter a domain like example\.com/i],
  ])('refuses %s when it is submitted, and says why', (typed, reason) => {
    const { type, submit, onAdd } = openWith();
    type(typed);
    expect(screen.queryByRole('alert')).toBeNull();

    submit();
    expect(screen.getByRole('alert')).toHaveTextContent(reason);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it.each([
    ['example.com', [root]],
    ['203.0.113.7', [{ type: 'cidr', value: '203.0.113.7/32' }]],
  ])('does not add %s twice', (typed, existing) => {
    const { type, submit, onAdd } = openWith(existing);
    type(typed);
    submit();

    expect(screen.getByRole('alert')).toHaveTextContent('already a target of this scope');
    expect(onAdd).not.toHaveBeenCalled();
  });
});
