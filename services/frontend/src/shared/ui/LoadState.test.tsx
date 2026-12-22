import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { LoadError, RecordPlaceholder } from './LoadState';

const failed = (status: number, message: string) =>
  Object.assign(new ApiError(ERROR_CODES.INTERNAL_UNEXPECTED, message), { status });

const placeholder = (query: { isLoading: boolean; error: unknown }, refetch = vi.fn()) => {
  render(<RecordPlaceholder kind="asset" icon="assets" backLink={<a href="/assets">Assets</a>} query={{ ...query, refetch }} />);
  return refetch;
};

describe('RecordPlaceholder', () => {
  it('says that it is reading', () => {
    placeholder({ isLoading: true, error: null });
    expect(screen.getByRole('status')).toHaveTextContent('Reading this asset');
  });

  it('says that the record is not here on a 404, and on an address that is no id', () => {
    placeholder({ isLoading: false, error: failed(404, 'Asset not found') });
    placeholder({ isLoading: false, error: failed(400, 'Invalid id') });
    expect(screen.getAllByText('This asset is not here')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  it('says that it could not be loaded, why, and tries again', () => {
    const refetch = placeholder({ isLoading: false, error: failed(500, 'The database is not available.') });
    expect(screen.getByText('Could not load this asset.')).toBeInTheDocument();
    expect(screen.getByText('The database is not available.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('LoadError', () => {
  it('says what to do when this browser is not signed in', () => {
    render(<LoadError subject="your risks" error={failed(401, 'Unauthorized')} onRetry={vi.fn()} />);
    expect(screen.getByText(/open null ai again from its link/i)).toBeInTheDocument();
  });
});
