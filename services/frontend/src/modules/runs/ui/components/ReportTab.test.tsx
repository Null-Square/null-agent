import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, ERROR_CODES } from '@shared/lib/apiError';
import { ReportTab } from './ReportTab';

const mocks = vi.hoisted(() => ({ get: vi.fn(), saveBlob: vi.fn(), error: vi.fn(), images: vi.fn() }));
vi.mock('@shared/api', () => ({ fetchApi: { get: mocks.get } }));
vi.mock('@shared/lib/saveBlob', () => ({ saveBlob: mocks.saveBlob }));
vi.mock('@shared/services/toastService', () => ({ toastService: { error: mocks.error } }));
vi.mock('@modules/sessions', () => ({
  useSessionArtifactsQuery: () => ({ data: [{ id: 'shot' }] }),
  useSessionImages: mocks.images,
}));

const show = (title = 'Web shop: yearly / test') =>
  render(<MemoryRouter><ReportTab sessionId="s1" title={title} markdown="# Findings" /></MemoryRouter>);

describe('ReportTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.images.mockReturnValue(() => null);
  });

  it('shows the report and looks for its pictures among the files of the session', () => {
    show();

    expect(screen.getByRole('heading', { name: 'Findings' })).toBeInTheDocument();
    expect(mocks.images).toHaveBeenCalledWith('s1', [{ id: 'shot' }]);
  });

  it('saves the PDF that the server makes, under the name of the assessment', async () => {
    const pdf = new Blob(['%PDF']);
    mocks.get.mockResolvedValue({ data: pdf });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));

    expect(screen.getByRole('button', { name: 'Making the PDF' })).toBeDisabled();
    await waitFor(() => expect(mocks.saveBlob).toHaveBeenCalledWith(pdf, 'Web shop yearly test.pdf'));
    expect(mocks.get).toHaveBeenCalledWith('/ai-agent/sessions/s1/report/pdf', { responseType: 'blob' });
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  });

  it('says why there is no PDF, and still hands out the text', async () => {
    mocks.get.mockRejectedValue(new ApiError(ERROR_CODES.INTERNAL_DEPENDENCY_FAILED, 'The browser that makes the PDF did not start.'));
    show('***');
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Could not make the PDF', 'The browser that makes the PDF did not start.'));

    fireEvent.click(screen.getByRole('button', { name: 'Download Markdown' }));
    const [file, name] = mocks.saveBlob.mock.calls[0] as [Blob, string];
    expect(name).toBe('Security assessment.md');
    expect(file.size).toBe('# Findings'.length);
  });
});
