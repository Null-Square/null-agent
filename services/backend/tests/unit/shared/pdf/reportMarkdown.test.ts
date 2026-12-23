import { describe, expect, it } from 'vitest';
import { renderReportMarkdown } from '@/shared/pdf/reportMarkdown';

const html = (markdown: string, images?: Parameters<typeof renderReportMarkdown>[1]) =>
  renderReportMarkdown(markdown, images).html;
/** What a reader sees: the text without tags and break opportunities. */
const shown = (markdown: string) =>
  html(markdown)
    .replace(/<[^>]*>/gu, '')
    .replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, '&')
    .trim();

describe('HTML in a report is evidence, not markup', () => {
  it.each([
    ['in a sentence', 'The page answers <script>alert(1)</script> to everyone.'],
    ['of its own', '<img src=x onerror="alert(1)">'],
    ['in a heading', '# Payload <svg onload=alert(1)>'],
    ['in a table', '| a |\n|---|\n| <iframe src="javascript:alert(1)"></iframe> |'],
    ['in a link', '[<img src=x onerror=alert(1)>](https://example.com)'],
    ['inside of a tag that is allowed', '<details open ontoggle=alert(1)>x</details>'],
    ['in a summary', '<details><summary><img src=x onerror=alert(1)></summary></details>'],
    ['in the text after an opening tag', '<code><b onclick=alert(1)>x</code>'],
    ['in capital letters', '<SCRIPT>alert(1)</SCRIPT> and <BR onclick=alert(1)>'],
  ])('shows a payload %s as text', (_place, markdown) => {
    const result = html(markdown);
    const tags = [...result.matchAll(/<\/?([a-z][\w-]*)([^>]*)>/giu)];
    expect(tags.map(([, name]) => name?.toLowerCase())).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^(?:script|img|svg|iframe|b)$/u)]),
    );
    expect(tags.map(([, , attributes]) => attributes).join(' ')).not.toMatch(/on\w+=|javascript:/iu);
    expect(shown(markdown)).toMatch(/alert\(1\)/u);
  });

  it('keeps the few tags that only arrange text, and drops comments', () => {
    expect(html('one<br>two<br/>three')).toBe('<p>one<br>two<br/>three</p>\n');
    expect(html('H<sub>2</sub>O and <kbd>Ctrl</kbd>')).toBe('<p>H<sub>2</sub>O and <kbd>Ctrl</kbd></p>\n');
    expect(html('<!-- nullsquare:canonical-compliance:start -->\n\nText')).toBe('<p>Text</p>\n');
    expect(html('<!-- one\n\ntwo -->\n\nText')).toBe('<p>Text</p>\n');
  });

  it('prints what a screen would fold away', () => {
    expect(html('<details><summary>Request</summary>\n\nGET /\n\n</details>'))
      .toBe('<p class="report-summary">Request</p><p>GET /</p>\n');
  });

  it('shows entities the way Markdown does: decoded in text, as typed in code', () => {
    expect(shown('&lt;script&gt; &amp; co')).toBe('<script> & co');
    expect(html('`&lt;script&gt;`')).toBe('<p><code>&amp;lt;script&amp;gt;</code></p>\n');
  });
});

describe('links', () => {
  it('link to web and mail addresses', () => {
    expect(html('[a](https://example.com/?a=1&b=2)')).toBe('<p><a href="https://example.com/?a=1&amp;b=2">a</a></p>\n');
    expect(html('[a](mailto:team@example.com)')).toContain('<a href="mailto:team@example.com">');
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', '/runs/1', '//example.com/x'])(
    'show %s as text next to its label', (address) => {
      expect(html(`[label](${address})`)).not.toContain('<a');
      expect(shown(`[label](${address})`)).toBe(`label (${address})`);
    });

  it('leave out where a link inside of the document leads, because the pages have no such places', () => {
    expect(html('[Findings](#findings)')).toBe('<p>Findings</p>\n');
  });

  it('cannot be left through a quote', () => {
    const result = html('[a](<https://example.com/" onmouseover="alert(1)>)');
    expect(result).toMatch(/^<p><a href="[^"]*">a<\/a><\/p>\n$/u);
  });
});

describe('pictures', () => {
  const images = [{
    sourcePaths: ['artifact:a-1', '.artifacts/browser/screenshots/login page.png', 'sessions/s-1/.artifacts/browser/screenshots/login page.png'],
    dataUrl: 'data:image/png;base64,abc123',
  }];

  it.each([
    '.artifacts/browser/screenshots/login%20page.png',
    './.artifacts/browser/screenshots/login%20page.png',
    '/workspace/.artifacts/browser/screenshots/Login%20Page.png',
    '<.artifacts\\browser\\screenshots\\login page.png>',
    '<login page.png>',
    'artifact:a-1',
  ])('embeds a screenshot that the text calls %s', (path) => {
    expect(html(`![Login](${path})`, images)).toBe(
      '<figure class="report-evidence-figure"><img src="data:image/png;base64,abc123" alt="Login" class="report-evidence-image"><figcaption>Login</figcaption></figure>\n',
    );
  });

  it('embeds one without a caption in place', () => {
    expect(html('![](artifact:a-1)', images)).toBe('<p><img src="data:image/png;base64,abc123" alt="" class="report-evidence-image"></p>\n');
  });

  it('never loads any other picture, and says that it is missing', () => {
    expect(html('![Logo](https://example.com/pixel.png)', images)).toBe('<p><span class="report-missing-image">Picture not included: Logo</span></p>\n');
    expect(html('![](https://example.com/pixel.png)', images)).toContain('Picture not included: https://example.com/pixel.png');
    expect(html('![%](%E0%A4%A)', images)).toContain('Picture not included: %');
    expect(html('![x](data:image/svg+xml,<svg/onload=alert(1)>)', images)).not.toContain('<img');
  });
});

describe('text for paper', () => {
  it('lets a long address continue on the next line, at a place that makes sense', () => {
    const address = 'https://shop.example.com/api/v2/customers/42/orders?include=items&sort=createdAt';
    const result = html(address);
    expect(result).toContain('customers/<wbr>');
    expect(result.replace(/<wbr>/gu, '')).toBe(`<p><a href="${address.replace('&', '&amp;')}">${address.replace('&', '&amp;')}</a></p>\n`);
    const token = 'x'.repeat(65);
    expect(html(`\`${token}\``)).toBe(`<p><code>${'x'.repeat(20)}<wbr>${'x'.repeat(20)}<wbr>${'x'.repeat(20)}<wbr>xxxxx</code></p>\n`);
  });

  it('keeps ordinary words whole, and never cuts an entity', () => {
    expect(html('Unverified authentication')).toBe('<p>Unverified authentication</p>\n');
    expect(html(`${'&lt;'.repeat(50)}`)).toMatch(/^<p>(?:(?:&lt;){1,20}(?:<wbr>)?)+<\/p>\n$/u);
  });

  it('breaks lines where the text does, like the app', () => {
    expect(html('one\ntwo')).toBe('<p>one<br>two</p>\n');
  });

  it('ticks a list off', () => {
    const result = html('- [x] done\n- [ ] open');
    expect(result).toContain('<span class="report-check">☑</span> done');
    expect(result).toContain('<span class="report-check">☐</span> open');
    expect(result).not.toContain('<input');
  });
});

describe('diagrams', () => {
  it('are noticed, and their source cannot leave its place', () => {
    const { html: result, hasDiagrams } = renderReportMarkdown('```mermaid\nflowchart LR\n  A["</pre><script>alert(1)</script>"]\n```');
    expect(hasDiagrams).toBe(true);
    expect(result).toBe('<pre class="mermaid">flowchart LR\n  A[&quot;&lt;/pre&gt;&lt;script&gt;alert(1)&lt;/script&gt;&quot;]</pre>\n');
  });

  it('are not what a text only pretends to have', () => {
    expect(renderReportMarkdown('<pre class="mermaid">flowchart LR</pre>').hasDiagrams).toBe(false);
    expect(renderReportMarkdown('```html\n<pre class="mermaid">x</pre>\n```').hasDiagrams).toBe(false);
  });
});
