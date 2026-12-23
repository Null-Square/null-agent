import { describe, expect, it, vi } from 'vitest';
import { bodyPages, coverPage, runningFooter, runningHeader, type ReportCover } from '@/shared/pdf/reportPages';

vi.mock('@/shared/pdf/reportAssets', () => ({
  reportFontFaces: () => '/* local fonts */',
  mermaidScriptSource: () => '/* local mermaid */',
}));

const cover: ReportCover = {
  title: 'Web shop',
  subject: 'shop.example.com',
  issuer: 'Acme Security',
  classification: 'CONFIDENTIAL',
  reference: '1A2B3C4D',
  date: new Date('2026-03-04T23:30:00Z'),
};
const policy = (html: string) => /http-equiv="Content-Security-Policy" content="([^"]*)"/u.exec(html)?.[1];

describe('the pages of a report', () => {
  it('names the assessment, what was assessed, who prepared it and when', () => {
    const html = coverPage(cover);
    for (const text of ['Web shop', 'shop.example.com', 'Acme Security', 'CONFIDENTIAL', '1A2B3C4D', '2026-03-04']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('/* local fonts */');
  });

  it('speaks for the organization that runs the app, never for its makers', () => {
    const everything = [coverPage(cover), bodyPages(cover.title, '<p>x</p>'), runningHeader(cover), runningFooter(cover)].join('');
    expect(everything).not.toMatch(/nullsquare|null2|digital signature/iu);
    expect(runningFooter(cover)).toContain('Acme Security');
  });

  it('leaves the issuer out while the organization has no name', () => {
    const unnamed = { ...cover, issuer: undefined };
    expect(coverPage(unnamed)).not.toContain('Prepared by');
    expect(coverPage(unnamed) + runningFooter(unnamed)).not.toContain('undefined');
  });

  it('shows names with HTML in them as they are written', () => {
    const payload = '</title><script>alert(1)</script>"';
    const hostile = { ...cover, title: payload, subject: payload, issuer: payload, reference: payload };
    for (const html of [coverPage(hostile), bodyPages(payload, ''), runningHeader(hostile), runningFooter(hostile)]) {
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    }
  });

  it('allows nothing but what is embedded, and no script', () => {
    for (const html of [coverPage(cover), bodyPages('x', '<p>x</p>')]) {
      expect(policy(html)).toBe("default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'");
      expect(html).not.toContain('<script');
      expect(html).not.toMatch(/(?:src|href)="https?:|url\(https?:/u);
    }
  });

  it('runs only its own scripts when there are diagrams to draw', () => {
    const html = bodyPages('x', '<pre class="mermaid">flowchart LR</pre>', 'n0nce');
    expect(policy(html)).toMatch(/; script-src 'nonce-n0nce'$/u);
    expect(html.match(/<script/gu)).toHaveLength(2);
    expect(html.match(/<script nonce="n0nce">/gu)).toHaveLength(2);
    expect(html).toContain('/* local mermaid */');
    expect(html).toContain("securityLevel: 'strict'");
  });
});
