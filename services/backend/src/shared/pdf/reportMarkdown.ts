import { Marked, type RendererObject } from 'marked';
import { escapeHtml } from './escapeHtml';

/** A picture that belongs to the report, under every path that its text may use for it. */
export interface ReportImage {
  sourcePaths: string[];
  dataUrl: string;
}

const normalizeImagePath = (value: string): string => {
  let path = value.trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not percent-encoded: the path is meant as it is.
  }
  return path
    .replace(/\\/g, '/')
    .replace(/^file:\/\/\/?/i, '')
    .replace(/^\/?workspace\//i, '')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .toLowerCase();
};

const findImage = (href: string, images: ReportImage[]): ReportImage | undefined => {
  const wanted = normalizeImagePath(href);
  if (!wanted) return undefined;
  return images.find(({ sourcePaths }) =>
    sourcePaths.map(normalizeImagePath).some(
      (source) => source === wanted || source.endsWith(`/${wanted}`) || wanted.endsWith(`/${source}`),
    ));
};

/** One character of a text, where Markdown counts `&lt;` as one too. */
const CHARACTER = /&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z]\w*);|[\s\S]/giu;
const isEntity = (character: string): boolean => character.length > 2 && character.startsWith('&');

/**
 * Text for a page of fixed width. Ordinary words stay whole. An address or a token gets places where it
 * may continue on the next line, or a table with one in it would push its other columns together.
 */
const textForPrint = (text: string, { entities }: { entities: boolean }): string =>
  text.replace(/\S+/gu, (word) => {
    const characters = entities ? word.match(CHARACTER) ?? [] : [...word];
    let sinceBreak = 0;
    return characters.map((character, index) => {
      const shown = entities && isEntity(character) ? character : escapeHtml(character);
      sinceBreak += 1;
      const breakable = characters.length > 24 && index < characters.length - 1
        && (sinceBreak >= 20 || (sinceBreak >= 6 && /[/?&=.,;:_-]/u.test(character)));
      if (!breakable) return shown;
      sinceBreak = 0;
      return `${shown}<wbr>`;
    }).join('');
  });

/** The HTML that models like to put into Markdown for its looks. It needs no attributes to do its work. */
const LAYOUT_HTML =
  /<!--[\s\S]*?-->|<\/?details(?:\s+open)?\s*>|<summary>([\s\S]*?)<\/summary>|<br\s*\/?>|<\/?(?:sub|sup|kbd)>/giu;

/**
 * HTML in a report is almost always evidence: a payload, or what a page answered. It is shown as text,
 * which also means that nothing a target returned can run in the page that becomes the PDF.
 */
const htmlAsText = (text: string, block: boolean): string => {
  const show = (part: string): string => {
    if (!block) return escapeHtml(part);
    return part.trim() ? `<pre><code>${escapeHtml(part.trim())}</code></pre>` : '';
  };
  let html = '';
  let end = 0;
  for (const match of text.matchAll(LAYOUT_HTML)) {
    html += show(text.slice(end, match.index));
    end = match.index + match[0].length;
    if (match[1] !== undefined) html += `<p class="report-summary">${escapeHtml(match[1].trim())}</p>`;
    // A comment is not for the reader, and what `<details>` folds away belongs in a printed report.
    else if (!/^<!--|^<\/?details/iu.test(match[0])) html += match[0].toLowerCase();
  }
  return html + show(text.slice(end));
};

const rendererFor = (images: ReportImage[]): RendererObject => ({
  html({ text, block }) {
    return htmlAsText(text, block === true);
  },

  text(token) {
    if ('tokens' in token && token.tokens) return this.parser.parseInline(token.tokens);
    // "escaped" only says that an HTML tag such as `<code>` stands before it.
    return textForPrint(token.text, { entities: !('escaped' in token && token.escaped) });
  },

  codespan({ text }) {
    return `<code>${textForPrint(text, { entities: false })}</code>`;
  },

  checkbox({ checked }) {
    return `<span class="report-check">${checked ? '☑' : '☐'}</span> `;
  },

  code({ text, lang }) {
    return /^mermaid\b/iu.test(lang ?? '') ? `<pre class="mermaid">${escapeHtml(text)}</pre>\n` : false;
  },

  /** Only addresses that lead somewhere from a PDF become links. Any other is shown, as part of the evidence. */
  link({ href, text, tokens }) {
    const label = this.parser.parseInline(tokens);
    if (/^(?:https?:|mailto:)/iu.test(href)) return `<a href="${escapeHtml(href)}">${label}</a>`;
    return href.startsWith('#') || text === href ? label : `${label} (${textForPrint(href, { entities: false })})`;
  },

  image({ href, text }) {
    const image = findImage(href, images);
    const caption = text.trim();
    if (!image) return `<span class="report-missing-image">Picture not included: ${escapeHtml(caption || href)}</span>`;
    const picture = `<img src="${escapeHtml(image.dataUrl)}" alt="${escapeHtml(text)}" class="report-evidence-image">`;
    return caption
      ? `<figure class="report-evidence-figure">${picture}<figcaption>${escapeHtml(caption)}</figcaption></figure>`
      : picture;
  },

  paragraph({ tokens }) {
    const body = this.parser.parseInline(tokens);
    return /^\s*<figure\b[\s\S]*<\/figure>\s*$/u.test(body) ? `${body.trim()}\n` : `<p>${body}</p>\n`;
  },
});

export interface RenderedReport {
  html: string;
  /** Diagrams are drawn by a script in the page. A report without any gets a page without scripts. */
  hasDiagrams: boolean;
}

/** Line breaks count, as they do where the app shows the same report. */
export const renderReportMarkdown = (markdown: string, images: ReportImage[] = []): RenderedReport => {
  const html = new Marked({ gfm: true, breaks: true, renderer: rendererFor(images) }).parse(markdown, { async: false });
  return { html, hasDiagrams: html.includes('<pre class="mermaid">') };
};
