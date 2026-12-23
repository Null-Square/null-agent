/**
 * The PDF of a report, with a real browser and a real database.
 *
 * The first part needs a Chromium (PUPPETEER_EXECUTABLE_PATH or /usr/bin/chromium), the second a
 * database (TEST_DATABASE_URL). Each is skipped where it is not there.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/db/client';
import { agentSessions, codeReviewReports, organizations, runs, scopes, users } from '@/db/schema';
import { findReportRun } from '@/domains/security-ops/runs/findReportRun';
import { launchChromium, type RunningChromium } from '@/shared/browser/chromiumRuntime';
import { PdfReportService } from '@/shared/pdf/PdfReportService';
import { renderReportMarkdown } from '@/shared/pdf/reportMarkdown';
import { bodyPages, type ReportCover } from '@/shared/pdf/reportPages';

const hasChromium = [process.env.PUPPETEER_EXECUTABLE_PATH, '/usr/bin/chromium'].some((file) => file && existsSync(file));

const cover: ReportCover = {
  title: 'Web shop', subject: 'shop.example.com', issuer: 'Acme', classification: 'CONFIDENTIAL', reference: '1A2B3C4D', date: new Date('2026-03-04T00:00:00Z'),
};

describe.runIf(hasChromium)('a report in the browser that prints it', () => {
  let chromium: RunningChromium;
  beforeAll(async () => {
    chromium = await launchChromium('nullai-pdf-test');
  });
  afterAll(async () => {
    await chromium.close();
  });

  /** The page with its diagrams drawn, after a click on everything in it. */
  const open = async (html: string) => {
    const page = await chromium.browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate('window.diagramsDrawn');
    await page.evaluate("document.querySelectorAll('*').forEach((node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true })))");
    return page;
  };

  it('draws the diagrams and runs nothing that the text brought along', async () => {
    const own = "window.owned = true; document.title = 'owned'";
    const { html } = renderReportMarkdown([
      `A <script>${own}</script> in the text.`,
      `<img src=x onerror="${own}">`,
      '```mermaid', 'flowchart LR', `  A[Browser] --> B["<img src=x onerror=${own}>"]`, `  click A "javascript:${own}"`, `  click B call own()`, '```',
      '```mermaid', '%%{init: {"securityLevel": "loose", "htmlLabels": true}}%%', 'flowchart LR', `  A["<img src=x onerror='window.owned=1'>"]`, '```',
      '```mermaid', 'flowchart LR', '  A[[[ not a diagram', '```',
    ].join('\n\n').replace(/```mermaid\n\n([\s\S]*?)\n\n```/gu, (block) => block.replace(/\n\n/gu, '\n')));
    const page = await open(bodyPages('Report', html, 'n0nce'));

    expect(await page.evaluate('window.owned')).toBeUndefined();
    expect(await page.title()).toBe('Report');
    expect(await page.evaluate("document.querySelectorAll('pre.mermaid > svg').length")).toBe(2);
    expect(await page.evaluate("document.querySelectorAll('script, iframe, object, [onerror], [onclick]').length")).toBe(2);
    expect(await page.evaluate("[...document.querySelectorAll('a')].map((link) => String(link.getAttribute('href') ?? link.getAttribute('xlink:href')))"))
      .not.toEqual(expect.arrayContaining([expect.stringMatching(/^javascript:/iu)]));
    // What cannot be drawn stays readable.
    expect(await page.evaluate("document.body.innerText")).toContain('A[[[ not a diagram');
  });

  it('is stopped by its policy even if HTML got through', async () => {
    const page = await open(bodyPages('Report', '<img src=x onerror="window.owned = true"><script>window.owned = true</script>', 'n0nce'));
    expect(await page.evaluate('window.owned')).toBeUndefined();
  });

  it('becomes a document with a cover and as many pages as it takes', async () => {
    const report = await new PdfReportService().generateReport({
      markdown: `# Findings\n\n${'A paragraph about a weakness.\n\n'.repeat(120)}`,
      cover,
    });
    const document = await PDFDocument.load(report);
    expect(document.getPageCount()).toBeGreaterThan(3);
    expect(document.getTitle()).toBe('Web shop');
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('findReportRun', () => {
  const mark = randomUUID();
  const sessions: Record<'lead' | 'planner' | 'executor' | 'chat', string> = { lead: '', planner: '', executor: '', chat: '' };
  let runId: string;
  let userId: string;
  let organizationId: string;
  let scopeId: string;

  beforeAll(async () => {
    [{ id: userId }] = await db.insert(users).values({ email: `${mark}@example.com`, password_hash: 'unused' }).returning({ id: users.id });
    [{ id: organizationId }] = await db.insert(organizations).values({ name: 'Acme', slug: mark }).returning({ id: organizations.id });
    [{ id: scopeId }] = await db.insert(scopes).values({ organizationId, name: 'Web shop' }).returning({ id: scopes.id });
    for (const role of Object.keys(sessions) as Array<keyof typeof sessions>) {
      [{ id: sessions[role] }] = await db
        .insert(agentSessions)
        .values({ userId, mode: 'automated', title: role, workspaceDir: `/tmp/${mark}` })
        .returning({ id: agentSessions.id });
    }
    [{ id: runId }] = await db.insert(runs).values({
      organizationId, scopeId, userId, title: 'Yearly test', goal: 'Test the shop', status: 'completed',
      sessionId: sessions.lead, plannerSessionId: sessions.planner, executorSessionId: sessions.executor,
    }).returning({ id: runs.id });
  });
  afterAll(async () => {
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(users).where(eq(users.id, userId));
  });

  it.each(['lead', 'planner', 'executor'] as const)('finds the assessment of its %s session', async (role) => {
    expect(await findReportRun(db, sessions[role])).toEqual({
      id: runId, title: 'Yearly test', goal: 'Test the shop', scopeName: 'Web shop', organizationName: 'Acme',
      codeReviewReport: null,
    });
  });

  it('brings along what a code review concluded, because that is no file of its session', async () => {
    const [{ id }] = await db.insert(codeReviewReports).values({
      organizationId, scopeId, runId, executiveSummary: 'Fine', scopeSummary: 'All', markdown: '# Code Review Report',
      completeness: 'complete', contentSha256: 'x',
    }).returning({ id: codeReviewReports.id });

    expect(await findReportRun(db, sessions.executor)).toMatchObject({
      codeReviewReport: { markdown: '# Code Review Report', writtenAt: expect.any(Date) },
    });
    await db.delete(codeReviewReports).where(eq(codeReviewReports.id, id));
  });

  it('finds none for a chat, or for an id that is not one', async () => {
    expect(await findReportRun(db, sessions.chat)).toBeUndefined();
    expect(await findReportRun(db, 'not-an-id')).toBeUndefined();
  });
});
