import { describe, expect, it, vi } from 'vitest';
import { reportCover, reportImages } from '@/interfaces/http/controllers/ai-agent/services/sessionReportPdf';
import type { SessionArtifact } from '@/domains/agent-brain/domain/types';

const sessionId = '1a2b3c4d-0000-4000-8000-000000000000';
const writtenAt = new Date('2026-06-01T00:00:00Z');
const run = { id: 'run-1', title: 'Readiness assessment', goal: 'Assess the shop', scopeName: 'Web shop', organizationName: 'Acme', codeReviewReport: null };

describe('reportCover', () => {
  it('describes the assessment, not the step that wrote the report', () => {
    expect(reportCover({ sessionId, sessionTitle: 'Continue the reporting phase from the saved checkpoint', run, writtenAt })).toEqual({
      title: 'Readiness assessment',
      subject: 'Web shop',
      issuer: 'Acme',
      classification: 'CONFIDENTIAL',
      reference: '1A2B3C4D',
      date: writtenAt,
    });
  });

  it('uses the title of a chat, and the owner\'s organization', () => {
    expect(reportCover({ sessionId, sessionTitle: 'Login page', organizationName: 'Acme', writtenAt }))
      .toMatchObject({ title: 'Login page', issuer: 'Acme' });
  });

  it('says nothing twice, and shortens a long goal', () => {
    const untitled = { ...run, title: null };
    expect(reportCover({ sessionId, run: untitled, writtenAt })).toMatchObject({ title: 'Web shop' });
    expect(reportCover({ sessionId, run: untitled, writtenAt })).not.toHaveProperty('subject');
    const cover = reportCover({ sessionId, run: { ...run, scopeName: null, goal: 'Look at everything. '.repeat(20) }, writtenAt });
    expect(cover.subject).toHaveLength(80);
    expect(cover.subject).toMatch(/…$/u);
  });

  it('names no issuer as long as the organization has no name of its own', () => {
    expect(reportCover({ sessionId, organizationName: 'My Organization', writtenAt })).not.toHaveProperty('issuer');
    expect(reportCover({ sessionId, writtenAt }).title).toBe('Security assessment');
  });
});

describe('reportImages', () => {
  const artifact = (originalName: string, sizeBytes = 3): SessionArtifact => ({
    id: `id-${originalName}`, filePath: `sessions/${sessionId}/${originalName}`, originalName, fileType: 'png', sizeBytes, createdAt: 0,
  });
  const screenshot = '.artifacts/browser/screenshots/login.png';

  it('embeds the screenshots of the browser, under every name the text may use', async () => {
    const images = await reportImages(sessionId, [artifact(screenshot), artifact('report.md'), artifact('chart.png'), artifact('.artifacts/browser/screenshots/page.svg')],
      async () => Buffer.from([1, 2, 3]));
    expect(images).toEqual([{
      sourcePaths: [`artifact:id-${screenshot}`, screenshot, `sessions/${sessionId}/${screenshot}`, screenshot],
      dataUrl: 'data:image/png;base64,AQID',
    }]);
  });

  it('leaves out what is too large or cannot be read, and keeps the rest', async () => {
    const read = vi.fn(async ({ id }: SessionArtifact) => {
      if (id.includes('gone')) throw new Error('not found');
      return Buffer.alloc(id.includes('grown') ? 6 * 1024 * 1024 : 3);
    });
    const folder = '.artifacts/browser/screenshots';
    const images = await reportImages(sessionId, [
      artifact(`${folder}/huge.png`, 6 * 1024 * 1024), artifact(`${folder}/grown.png`), artifact(`${folder}/gone.png`), artifact(`${folder}/fine.jpg`),
    ], read);
    expect(images.map(({ dataUrl }) => dataUrl)).toEqual(['data:image/jpeg;base64,AAAA']);
    expect(read).not.toHaveBeenCalledWith(expect.objectContaining({ id: `id-${folder}/huge.png` }));
  });
});
