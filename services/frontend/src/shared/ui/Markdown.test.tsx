import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render as renderPlain, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Markdown, type FindImage } from './Markdown';

vi.mock('./MermaidDiagram', () => ({
  MermaidDiagram: ({ chart }: { chart: string }) => <div data-testid="diagram">{chart}</div>,
}));

const show = (text: string, findImage?: FindImage) =>
  renderPlain(<MemoryRouter><Markdown text={text} findImage={findImage} /></MemoryRouter>);

describe('Markdown', () => {
  it('shows HTML from a target as text', () => {
    const { container } = show('Payload: <img src=x onerror="alert(1)"> and <script>alert(2)</script>');

    expect(container.querySelector('img, script')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror="alert(1)">');
  });

  it('drops addresses that would run something', () => {
    const { container } = show('[one](javascript:alert(1)) [two](data:text/html,<script>alert(1)</script>) [three](vbscript:x)');

    expect(container.querySelector('a[href]')).toBeNull();
    expect(container).toHaveTextContent('one');
  });

  it('opens other sites in a tab of their own, and pages of the app in place', () => {
    show('[site](https://example.com/a) and [risk](/risks/1) and [odd](//evil.example)');

    const site = screen.getByRole('link', { name: 'site' });
    expect(site).toHaveAttribute('target', '_blank');
    expect(site).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByRole('link', { name: 'risk' })).not.toHaveAttribute('target');
    // Two slashes are another site, not a page of the app.
    expect(screen.getByRole('link', { name: 'odd' })).toHaveAttribute('target', '_blank');
  });

  it('puts code in one box that can be copied, and draws diagrams', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { container } = show('```http\nGET / HTTP/1.1\nHost: a\n```\n\n```mermaid\ngraph TD;\nA-->B;\n```');

    expect(container.querySelectorAll('pre')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Copy this block' }));
    await screen.findByRole('button', { name: 'Copied' });
    expect(writeText).toHaveBeenCalledWith('GET / HTTP/1.1\nHost: a');
    expect(screen.getByTestId('diagram').textContent).toBe('graph TD;\nA-->B;');
    vi.unstubAllGlobals();
  });

  it('starts its headings below the title of the page', () => {
    show('# Report\n\n## Scope');

    expect(screen.getByRole('heading', { level: 2, name: 'Report' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Scope' })).toBeInTheDocument();
  });

  describe('pictures', () => {
    beforeEach(() => {
      URL.createObjectURL = vi.fn(() => 'blob:shot');
      URL.revokeObjectURL = vi.fn();
    });
    afterEach(() => vi.restoreAllMocks());

    it('never loads one from another site, and says where it would come from', () => {
      const { container } = show('![pixel](https://tracker.example/p.gif?who=me)', () => null);

      expect(container.querySelector('img')).toBeNull();
      expect(container).toHaveTextContent('Picture not loaded: pixel (tracker.example)');
      expect(screen.getByRole('link', { name: 'tracker.example' })).toHaveAttribute('href', 'https://tracker.example/p.gif?who=me');
    });

    it.each(['data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', 'http://[broken', 'file:///etc/passwd'])('gives no link for %s', (src) => {
      const { container } = show(`![shot](<${src}>)`);

      expect(container.querySelector('img, a')).toBeNull();
      expect(container).toHaveTextContent('Picture not loaded: shot');
    });

    it('fetches a screenshot of the session and gives its memory back', async () => {
      const load = vi.fn().mockResolvedValue(new Blob(['png']));
      const findImage = vi.fn((src: string) => (src === '.artifacts/browser/screenshots/login.png' ? load : null));
      const { container, unmount } = show('![The login page](.artifacts/browser/screenshots/login.png)', findImage);

      await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', 'blob:shot'));
      expect(container.querySelector('img')).toHaveAttribute('alt', 'The login page');
      unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:shot');
    });

    it('says when a screenshot cannot be fetched', async () => {
      const load = vi.fn().mockRejectedValue(new Error('gone'));
      show('![Proof](a.png)', () => load);

      expect(await screen.findByText(/The picture could not be fetched/)).toHaveTextContent('Proof');
    });
  });
});
