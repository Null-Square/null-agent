import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { PdfReportService, getPdfReportService } from '@/shared/pdf/PdfReportService';
import type { ReportCover } from '@/shared/pdf/reportPages';

const chromium = vi.hoisted(() => ({ launchChromium: vi.fn() }));

vi.mock('@/shared/browser/chromiumRuntime', () => ({ launchChromium: chromium.launchChromium }));
vi.mock('@/shared/pdf/reportAssets', () => ({
  reportFontFaces: () => '/* local fonts */',
  mermaidScriptSource: () => '/* local mermaid */',
}));

const cover: ReportCover = {
  title: 'Web shop', issuer: 'Acme', classification: 'CONFIDENTIAL', reference: '1A2B3C4D', date: new Date('2026-03-04T00:00:00Z'),
};

const samplePdf = async (pages: number): Promise<Uint8Array> => {
  const document = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) document.addPage();
  return document.save();
};

const fakePage = (pdf: Uint8Array) => ({
  setRequestInterception: vi.fn().mockResolvedValue(undefined),
  on: vi.fn(),
  setJavaScriptEnabled: vi.fn().mockResolvedValue(undefined),
  setContent: vi.fn().mockResolvedValue(undefined),
  evaluate: vi.fn().mockResolvedValue(undefined),
  pdf: vi.fn().mockResolvedValue(pdf),
});

describe('PdfReportService', () => {
  let first: ReturnType<typeof fakePage>;
  let rest: ReturnType<typeof fakePage>;
  const close = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    close.mockResolvedValue(undefined);
    first = fakePage(await samplePdf(1));
    rest = fakePage(await samplePdf(3));
    chromium.launchChromium.mockResolvedValue({
      browser: { newPage: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(rest) },
      close,
    });
  });

  it('joins the cover and the report into one document that says whose it is', async () => {
    const report = await new PdfReportService().generateReport({ markdown: '# Title', cover });

    const document = await PDFDocument.load(report);
    expect(document.getPageCount()).toBe(4);
    expect(document.getTitle()).toBe('Web shop');
    expect(document.getAuthor()).toBe('Acme');
    expect(first.setContent.mock.calls[0]![0]).toContain('cover-page');
    expect(rest.setContent.mock.calls[0]![0]).toContain('<h1>Title</h1>');
    expect(rest.pdf).toHaveBeenCalledWith(expect.objectContaining({ displayHeaderFooter: true }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('loads nothing: embedded data passes, every address is refused', async () => {
    await new PdfReportService().generateReport({ markdown: 'x', cover });

    for (const page of [first, rest]) {
      expect(page.setRequestInterception).toHaveBeenCalledWith(true);
      expect(page.setRequestInterception.mock.invocationCallOrder[0]).toBeLessThan(page.setContent.mock.invocationCallOrder[0]!);
      const onRequest = page.on.mock.calls.find(([event]) => event === 'request')![1];
      const request = (url: string) => {
        const made = { url: () => url, continue: vi.fn(), abort: vi.fn() };
        onRequest(made);
        return made;
      };
      expect(request('data:image/png;base64,abc').continue).toHaveBeenCalled();
      for (const address of ['http://host.docker.internal:25432/', 'https://cdn.example/mermaid.js', 'file:///etc/passwd']) {
        const refused = request(address);
        expect(refused.abort).toHaveBeenCalled();
        expect(refused.continue).not.toHaveBeenCalled();
      }
    }
  });

  it('switches scripts off, unless there is a diagram to draw', async () => {
    await new PdfReportService().generateReport({ markdown: 'No diagram', cover });
    expect(first.setJavaScriptEnabled).toHaveBeenCalledWith(false);
    expect(rest.setJavaScriptEnabled).toHaveBeenCalledWith(false);
    expect(rest.evaluate).not.toHaveBeenCalled();
  });

  it('waits until the diagrams are drawn', async () => {
    await new PdfReportService().generateReport({ markdown: '```mermaid\nflowchart LR\n  A --> B\n```', cover });
    expect(first.setJavaScriptEnabled).toHaveBeenCalledWith(false);
    expect(rest.setJavaScriptEnabled).toHaveBeenCalledWith(true);
    expect(rest.evaluate).toHaveBeenCalledWith('window.diagramsDrawn');
    expect(rest.evaluate.mock.invocationCallOrder[0]).toBeLessThan(rest.pdf.mock.invocationCallOrder[0]!);
  });

  it('ends the browser when something goes wrong, too', async () => {
    rest.pdf.mockRejectedValue(new Error('Target closed'));
    await expect(new PdfReportService().generateReport({ markdown: 'x', cover })).rejects.toThrow('Target closed');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps a singleton instance', () => {
    expect(getPdfReportService()).toBe(getPdfReportService());
  });
});
