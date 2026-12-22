import { randomBytes } from 'node:crypto';
import type { Browser, PDFOptions } from 'puppeteer';
import { PDF_PAGE_LOAD_MS } from '@/config/timeouts';
import { launchChromium } from '@/shared/browser/chromiumRuntime';
import { logger } from '@/shared/logger';
import { renderReportMarkdown, type ReportImage } from './reportMarkdown';
import { bodyPages, coverPage, runningFooter, runningHeader, type ReportCover } from './reportPages';

export interface PdfReportOptions {
  markdown: string;
  cover: ReportCover;
  images?: ReportImage[];
}

/**
 * Prints a page that loads nothing from anywhere: what it shows is embedded (data: URIs, fonts,
 * mermaid), and nothing in a finding may make this computer fetch an address. Each document gets a
 * page of its own, because a page keeps the policy of the first document it was given.
 */
const print = async (browser: Browser, html: string, options: PDFOptions, scripts = false): Promise<Uint8Array> => {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url === 'about:blank') {
      void request.continue();
    } else {
      void request.abort('blockedbyclient');
    }
  });
  await page.setJavaScriptEnabled(scripts);
  await page.setContent(html, { waitUntil: 'load', timeout: PDF_PAGE_LOAD_MS });
  if (scripts) await page.evaluate('window.diagramsDrawn');
  return page.pdf({ format: 'A4', printBackground: true, timeout: PDF_PAGE_LOAD_MS, ...options });
};

const printReport = async (browser: Browser, { markdown, cover, images }: PdfReportOptions): Promise<Uint8Array[]> => {
  const { html, hasDiagrams } = renderReportMarkdown(markdown, images);
  const nonce = hasDiagrams ? randomBytes(16).toString('base64') : undefined;
  return [
    await print(browser, coverPage(cover), {}),
    await print(browser, bodyPages(cover.title, html, nonce), {
      margin: { top: '70px', bottom: '50px', left: '40px', right: '40px' },
      displayHeaderFooter: true,
      headerTemplate: runningHeader(cover),
      footerTemplate: runningFooter(cover),
    }, hasDiagrams),
  ];
};

const join = async (parts: Uint8Array[], cover: ReportCover): Promise<Buffer> => {
  const { PDFDocument } = await import('pdf-lib');
  const report = await PDFDocument.create();
  report.setTitle(cover.title);
  if (cover.issuer) report.setAuthor(cover.issuer);
  report.setCreator('Null AI');
  report.setCreationDate(new Date());
  for (const part of parts) {
    const source = await PDFDocument.load(part);
    for (const page of await report.copyPages(source, source.getPageIndices())) report.addPage(page);
  }
  return Buffer.from(await report.save());
};

export class PdfReportService {
  private readonly log = logger.child({ scope: 'PdfReportService' });

  async generateReport(options: PdfReportOptions): Promise<Buffer> {
    const { reference } = options.cover;
    const startedAt = Date.now();
    const { browser, close } = await launchChromium('nullai-pdf');
    try {
      const report = await join(await printReport(browser, options), options.cover);
      this.log.info({ reference, durationMs: Date.now() - startedAt, bytes: report.length }, 'PDF generation completed');
      return report;
    } catch (error) {
      this.log.error({ err: error, reference, durationMs: Date.now() - startedAt }, 'PDF generation failed');
      throw error;
    } finally {
      await close();
    }
  }
}

let pdfReportService: PdfReportService | null = null;

export const getPdfReportService = (): PdfReportService => {
  pdfReportService ??= new PdfReportService();
  return pdfReportService;
};
