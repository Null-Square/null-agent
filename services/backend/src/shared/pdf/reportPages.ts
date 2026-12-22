import { escapeHtml } from './escapeHtml';
import { mermaidScriptSource } from './reportAssets';
import { reportStyles } from './reportStyles';

export type ReportClassification = 'CONFIDENTIAL' | 'INTERNAL' | 'PUBLIC';

/** What the cover and the running header say about a report. */
export interface ReportCover {
  title: string;
  /** What was assessed. */
  subject?: string;
  /** Who gives the report out: the organization that runs Null AI, not its makers. */
  issuer?: string;
  classification: ReportClassification;
  reference: string;
  date: Date;
}

const HANDLING: Record<ReportClassification, string> = {
  CONFIDENTIAL: 'This document describes security weaknesses. Share it only with people who need it.',
  INTERNAL: 'This document is for internal use.',
  PUBLIC: '',
};

/**
 * The last word on what a report page may do, whatever its content turns out to be: show what is
 * embedded in it. The only script that runs is the one that draws the diagrams.
 */
const contentPolicy = (scriptNonce?: string): string =>
  [
    "default-src 'none'",
    'img-src data:',
    'font-src data:',
    "style-src 'unsafe-inline'",
    ...(scriptNonce ? [`script-src 'nonce-${scriptNonce}'`] : []),
  ].join('; ');

const page = (title: string, body: string, scriptNonce?: string): string => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Security-Policy" content="${contentPolicy(scriptNonce)}">
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>${reportStyles()}</style>
</head>
<body>
${body}
</body>
</html>`;

const detail = (label: string, value: string): string => `
        <div class="cover-page__meta-item">
          <div class="cover-page__meta-label">${escapeHtml(label)}</div>
          <div class="cover-page__meta-value mono">${escapeHtml(value)}</div>
        </div>`;

/** The first page, printed without margins, header and footer. */
export const coverPage = (cover: ReportCover): string =>
  page(cover.title, `
  <div class="cover-page">
    <div class="cover-page__top-bar"></div>
    <div class="cover-page__grid-overlay"></div>

    <div class="cover-page__nav">
      <div class="cover-page__issuer">${escapeHtml(cover.issuer ?? '')}</div>
      <div class="cover-page__classification-band">${escapeHtml(cover.classification)}</div>
    </div>

    <div class="cover-page__content">
      <div class="cover-page__eyebrow">// Security assessment report</div>
      <h1 class="cover-page__title">${escapeHtml(cover.title)}</h1>
      ${cover.subject ? `<div class="cover-page__subtitle">${escapeHtml(cover.subject)}</div>` : ''}
      <div class="cover-page__rule"></div>
      <div class="cover-page__meta">${[
        ...(cover.issuer ? [detail('Prepared by', cover.issuer)] : []),
        detail('Date', cover.date.toISOString().slice(0, 10)),
        detail('Reference', cover.reference),
      ].join('')}
      </div>
    </div>

    <div class="cover-page__bottom-band">
      <div class="cover-page__bottom-text">Made with Null AI</div>
      <div class="cover-page__bottom-text cover-page__bottom-text--muted">${HANDLING[cover.classification]}</div>
    </div>
  </div>`);

/**
 * Draws the diagrams one after the other, with the fonts loaded so that labels fit their boxes. One
 * that cannot be drawn stays in the report as its source.
 */
const DRAW_DIAGRAMS = `
mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true,
  theme: 'base',
  fontFamily: 'Inter, sans-serif',
  themeVariables: {
    background: '#FFFFFF',
    primaryColor: '#FFFFFF',
    primaryTextColor: '#0A0A0A',
    primaryBorderColor: '#0A0A0A',
    lineColor: '#0A0A0A',
    secondaryColor: '#F2F2F2',
    tertiaryColor: '#FAFAF9',
  },
});
window.diagramsDrawn = (async () => {
  await Promise.all([document.fonts.load('400 16px Inter'), document.fonts.load('700 16px Inter')]);
  let number = 0;
  for (const block of document.querySelectorAll('pre.mermaid')) {
    try {
      const { svg } = await mermaid.render('diagram-' + (number += 1), block.textContent);
      block.innerHTML = svg;
    } catch {
      block.classList.remove('mermaid');
    }
  }
})();`;

/** The pages after the cover. `scriptNonce` is given when there are diagrams to draw. */
export const bodyPages = (title: string, html: string, scriptNonce?: string): string =>
  page(
    title,
    `<div class="report-content">\n${html}\n</div>${scriptNonce ? `
<script nonce="${scriptNonce}">${mermaidScriptSource()}</script>
<script nonce="${scriptNonce}">${DRAW_DIAGRAMS}</script>` : ''}`,
    scriptNonce,
  );

const BAR = "width: 100%; font-size: 8px; color: #676767; font-family: 'JetBrains Mono', monospace; display: flex; align-items: center; justify-content: space-between;";

/** Chromium prints these two outside of the page, so they bring their own styles. */
export const runningHeader = (cover: ReportCover): string => `
  <div style="${BAR} padding: 8px 40px 6px 40px; gap: 16px; border-bottom: 1px solid #E4E4E4;">
    <span style="flex: none; font-weight: 600; letter-spacing: 0.08em;">${escapeHtml(cover.reference)}</span>
    <span style="flex: 1; min-width: 0; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(cover.title)}</span>
    <span style="flex: none; font-weight: 700; letter-spacing: 0.16em; color: #E5484D; border: 1px solid rgba(229, 72, 77, 0.5); padding: 3px 8px;">${escapeHtml(cover.classification)}</span>
  </div>`;

export const runningFooter = (cover: ReportCover): string => `
  <div style="${BAR} padding: 0 40px 10px 40px;">
    <span>${escapeHtml(cover.issuer ?? '')}</span>
    <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
  </div>`;
