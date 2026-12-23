import { reportFontFaces } from './reportAssets';

/** The look of a report, with its fonts embedded. */
export const reportStyles = (): string => `
${reportFontFaces()}

:root {
  --mono: 'JetBrains Mono', 'SF Mono', Consolas, 'Courier New', monospace;
  --body: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: var(--body);
  font-size: 11px;
  line-height: 1.6;
  color: #0A0A0A;
  background: #ffffff;
  print-color-adjust: exact;
  /* Evidence is shown as it was typed: "-->" stays three characters. */
  font-variant-ligatures: none;
}

/* The cover: one full black page. */
.cover-page {
  position: relative;
  page-break-after: always;
  height: 100vh;
  width: 100%;
  background: #000000;
  color: #FFFFFF;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 48px 56px;
}

.cover-page__top-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: #FFFFFF;
}

.cover-page__grid-overlay {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px);
  background-size: 48px 48px;
  pointer-events: none;
  opacity: 0.7;
}

.cover-page__nav {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  z-index: 2;
}

.cover-page__issuer {
  font-family: var(--mono);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #FFFFFF;
  overflow-wrap: anywhere;
}

.cover-page__classification-band {
  font-family: var(--mono);
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.2em;
  white-space: nowrap;
  color: #E5484D;
  border: 1px solid rgba(255, 77, 79, 0.6);
  padding: 6px 14px;
}

.cover-page__content {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  max-width: 640px;
  z-index: 2;
}

.cover-page__eyebrow {
  font-family: var(--mono);
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.24em;
  color: #FFFFFF;
  opacity: 0.7;
  margin-bottom: 28px;
}

.cover-page__title {
  font-family: var(--mono);
  font-size: 44px;
  font-weight: 900;
  line-height: 1.1;
  text-transform: uppercase;
  letter-spacing: 0.01em;
  color: #FFFFFF;
  margin-bottom: 16px;
  overflow-wrap: anywhere;
}

.cover-page__subtitle {
  font-family: var(--body);
  font-size: 14px;
  font-weight: 500;
  color: #FFFFFF;
  opacity: 0.7;
  margin-bottom: 24px;
}

.cover-page__rule {
  width: 80px;
  height: 3px;
  background: #FFFFFF;
  margin: 12px 0 36px 0;
}

.cover-page__meta {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 28px;
  max-width: 560px;
}

.cover-page__meta-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cover-page__meta-label {
  font-family: var(--mono);
  font-size: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: #FFFFFF;
  opacity: 0.5;
}

.cover-page__meta-value {
  font-family: var(--body);
  font-size: 12px;
  font-weight: 600;
  color: #FFFFFF;
}

.cover-page__meta-value.mono {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 500;
}

.cover-page__bottom-band {
  position: relative;
  display: flex;
  align-items: center;
  gap: 18px;
  padding-top: 18px;
  border-top: 1px solid rgba(255,255,255,0.15);
  z-index: 2;
}

.cover-page__bottom-text {
  font-family: var(--mono);
  font-size: 9px;
  font-weight: 500;
  color: #FFFFFF;
  letter-spacing: 0.04em;
}

.cover-page__bottom-text--muted {
  opacity: 0.5;
  max-width: 320px;
  margin-left: auto;
  text-align: right;
}

.cover-page__bottom-divider {
  width: 1px;
  height: 14px;
  background: rgba(255,255,255,0.3);
}

/* The report itself: black on white. */
.report-content > :first-child {
  margin-top: 0;
}

.report-content h1 {
  font-family: var(--mono);
  font-size: 24px;
  font-weight: 900;
  color: #0A0A0A;
  border-bottom: 3px solid #0A0A0A;
  padding-bottom: 12px;
  margin: 40px 0 20px 0;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.report-content h2 {
  font-family: var(--mono);
  font-size: 18px;
  font-weight: 700;
  color: #0A0A0A;
  margin: 32px 0 16px 0;
  padding-left: 14px;
  border-left: 4px solid #0A0A0A;
}

.report-content h3 {
  font-family: var(--mono);
  font-size: 14px;
  font-weight: 600;
  margin: 24px 0 12px 0;
  text-transform: uppercase;
  color: #676767;
  letter-spacing: 0.5px;
}

.report-content p {
  margin-bottom: 12px;
  line-height: 1.7;
}

.report-content ul, .report-content ol {
  margin: 12px 0 12px 24px;
}

.report-content li {
  margin-bottom: 6px;
}

.report-content a {
  color: inherit;
  text-underline-offset: 2px;
}

.report-content strong {
  font-weight: 700;
  color: #0A0A0A;
}

.report-summary {
  font-weight: 700;
}

.report-missing-image {
  color: #676767;
  font-style: italic;
}

/* Code blocks */
.report-content pre {
  background: #F2F2F2;
  border: 1px solid #E4E4E4;
  border-left: 4px solid #0A0A0A;
  padding: 16px;
  margin: 16px 0;
  font-family: var(--mono);
  font-size: 10px;
  line-height: 1.5;
}

.report-content code {
  font-family: var(--mono);
  font-size: 10px;
  background: #F2F2F2;
  padding: 2px 6px;
}

/* Paper does not scroll: a long line continues on the next. */
.report-content {
  overflow-wrap: break-word;
}

.report-content pre {
  white-space: pre-wrap;
}

.report-content li:has(> .report-check),
.report-content li:has(> p > .report-check) {
  list-style: none;
  margin-left: -16px;
}

.report-content h1,
.report-content h2,
.report-content h3,
.report-content h4,
.report-summary {
  break-after: avoid;
}

.report-content tr {
  break-inside: avoid;
}

.report-content pre code {
  background: none;
  padding: 0;
}

/* Tables */
.report-content table {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0;
  font-size: 10px;
}

.report-content th {
  background: #0A0A0A;
  color: #ffffff;
  font-family: var(--mono);
  font-weight: 700;
  text-transform: uppercase;
  padding: 12px 8px;
  text-align: left;
  font-size: 9px;
  letter-spacing: 0.5px;
}

.report-content td {
  padding: 10px 8px;
  border-bottom: 1px solid #E4E4E4;
}

.report-content tr:nth-child(even) {
  background: #F2F2F2;
}

/* Blockquotes */
.report-content blockquote {
  background: #F2F2F2;
  border-left: 4px solid #0A0A0A;
  padding: 16px;
  margin: 16px 0;
  color: #676767;
}

.report-content img {
  max-width: 100%;
  height: auto;
}

.report-content figure.report-evidence-figure {
  margin: 18px auto;
  text-align: center;
  page-break-inside: avoid;
}

.report-content figure.report-evidence-figure img {
  margin: 0 auto;
}

.report-content figure figcaption {
  margin-top: 8px;
  font-family: var(--mono);
  font-size: 9px;
  line-height: 1.5;
  color: #676767;
}

.report-content img.report-evidence-image {
  display: block;
  max-height: 520px;
  object-fit: contain;
  margin: 18px auto;
  border: 1px solid #BFBFBF;
  background: #F2F2F2;
  page-break-inside: avoid;
}

/* Horizontal rules */
.report-content hr {
  border: none;
  border-top: 1px solid #E4E4E4;
  margin: 32px 0;
}

/* Mermaid diagrams */
.report-content pre.mermaid {
  break-inside: avoid;
}

.report-content pre.mermaid svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
`;
