import { describe, expect, it } from 'vitest';
import { transcriptOf, type TranscriptMessage } from './transcript';

const call = (id: string, name: string, asked: object) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(asked) } });
const answer = (id: string, content: unknown, outcome = 'succeeded', toolName?: string): TranscriptMessage => ({
  id,
  role: 'tool',
  content: typeof content === 'string' ? content : JSON.stringify(content),
  toolCallId: id,
  timestamp: Number(id),
  metadata: { toolExecution: { outcome, ...(toolName ? { toolName } : {}) } },
});
const asked = (...calls: object[]): TranscriptMessage => ({ id: 'asked', role: 'assistant', content: 'I look.', timestamp: 0, metadata: { tool_calls: calls } });

const steps = (...messages: TranscriptMessage[]) =>
  transcriptOf(messages).flatMap((entry) => (entry.kind === 'step' ? [[entry.tool, entry.subject, entry.outcome, entry.output]] : []));

describe('transcriptOf', () => {
  it('shows what the agent wrote and leaves out what it was told', () => {
    expect(transcriptOf([
      { id: '3', role: 'assistant', content: 'Done.', createdAt: '2026-04-02T10:02:00.000Z' },
      { id: '1', role: 'user', content: 'The whole internal task', createdAt: '2026-04-02T10:00:00.000Z' },
      { id: '2', role: 'assistant', content: 'I start.', createdAt: '2026-04-02T10:01:00.000Z' },
      { id: '4', role: 'assistant', content: 'A note to itself', metadata: { visibility: 'internal' } },
      { id: '5', role: 'assistant', content: '  ' },
    ])).toEqual([
      { id: '2', time: Date.parse('2026-04-02T10:01:00.000Z'), kind: 'text', text: 'I start.' },
      { id: '3', time: Date.parse('2026-04-02T10:02:00.000Z'), kind: 'text', text: 'Done.' },
    ]);
  });

  it('names a step by what was asked, and shows what came back as text', () => {
    expect(steps(
      asked(
        call('1', 'shell_run', { command: 'nmap -sV shop.lab\necho done' }),
        call('2', 'http_payload', { method: 'POST', url: 'http://shop.lab/login', body: 'x' }),
        call('3', 'python_session', { label: 'Decode the token', code: 'print(1)' }),
        call('4', 'file_read', { path: 'notes.md' }),
      ),
      answer('1', { ok: true, data: { jobId: 'j', stdout: '80/tcp open\n', stderr: 'slow host' } }),
      answer('2', { ok: true, data: { status_code: 401, interesting_headers: { server: 'nginx' }, body_preview: 'No.' } }),
      answer('3', { ok: true, data: { stdout: '', result_repr: "'admin'" } }),
      answer('4', { ok: true, data: { path: 'notes.md', totalLines: 2 } }),
    )).toEqual([
      ['Command', 'nmap -sV shop.lab', null, '80/tcp open\n\nslow host'],
      ['Request', 'POST http://shop.lab/login', null, 'HTTP 401\nserver: nginx\n\nNo.'],
      ['Script', 'Decode the token', null, "'admin'"],
      ['File', 'notes.md', null, '{\n  "path": "notes.md",\n  "totalLines": 2\n}'],
    ]);
  });

  it('says how a step went when it did not go well', () => {
    expect(steps(
      answer('1', { ok: false, message: 'The page did not load.' }, 'failed', 'browser_action'),
      answer('2', { ok: false, data: { url: 'http://bank.example' } }, 'blocked', 'http_payload'),
      answer('3', { ok: true, data: { command: 'rm -rf data' } }, 'awaiting_approval', 'shell_run'),
    ).map(([tool, subject, outcome]) => [tool, subject, outcome])).toEqual([
      ['Browser', 'The page did not load.', 'Failed'],
      ['Request', 'http://bank.example', 'Refused'],
      ['Command', 'rm -rf data', 'Waits for approval'],
    ]);
  });

  it('shows the message of a tool before its details', () => {
    expect(steps(answer('1', { ok: false, message: 'No room left.', data: { freeMb: 3 } }, 'failed', 'shell_run')))
      .toEqual([['Command', 'No room left.', 'Failed', 'No room left.\n\n{\n  "freeMb": 3\n}']]);
  });

  it('names the tool when neither the question nor the answer has a line to show', () => {
    expect(steps(
      asked(call('1', 'report_finalizer_preflight', { intendedMode: 'final' })),
      answer('1', { success: true, requiredMode: 'final' }),
      answer('2', { success: false, error: 'proof.replayArtifact is missing' }, 'failed', 'submit_validation_outcome'),
    )).toEqual([
      ['Report', 'report_finalizer_preflight', null, '{\n  "requiredMode": "final"\n}'],
      ['Risk', 'proof.replayArtifact is missing', 'Failed', 'proof.replayArtifact is missing'],
    ]);
  });

  it('copes with answers that are no JSON, and with tools it has no word for', () => {
    expect(steps(
      { id: '1', role: 'tool', content: '{ "cut off', timestamp: 1 },
      { id: '2', role: 'tool', content: 'first line\nsecond line', toolName: 'something_new', timestamp: 2 },
    )).toEqual([
      ['Tool', '{ "cut off', null, '{ "cut off'],
      ['Tool', 'first line', null, 'first line\nsecond line'],
    ]);
  });
});
