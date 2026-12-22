import { describe, expect, it } from 'vitest';
import type { ToolStreamState } from '@/types/chat';
import { consoleCommands } from './consoleOutput';

const stream = (fields: Partial<ToolStreamState> = {}): ToolStreamState =>
  ({ name: 'shell_run', chunks: [], status: 'completed', lastUpdated: 1, ...fields } as ToolStreamState);
const read = (fields: Partial<ToolStreamState>) => consoleCommands({ one: stream(fields) })[0]!;
const plain = (fields: Partial<ToolStreamState>) => read(fields).lines.map((line) => line.map(({ text }) => text).join(''));

describe('consoleCommands', () => {
  it('shows a command with its output, whatever the pieces it arrived in', () => {
    const { command, isRunning, problem } = read({ command: ' nmap -sV shop.lab ', status: 'running' });
    expect({ command, isRunning, problem }).toEqual({ command: 'nmap -sV shop.lab', isRunning: true, problem: null });
    expect(plain({ command: 'nmap', chunks: ['80/tcp op', 'en\n443/', 'tcp open\n\n'] })).toEqual(['80/tcp open', '443/tcp open']);
  });

  it('puts the latest at the end', () => {
    const commands = consoleCommands({
      a: stream({ name: 'a', command: 'second', lastUpdated: 20 }),
      b: stream({ name: 'b', command: 'first', lastUpdated: 10 }),
    });
    expect(commands.map(({ command }) => command)).toEqual(['first', 'second']);
  });

  it('keeps colours by their meaning, and drops everything else a terminal understands', () => {
    const { lines } = read({
      command: 'nuclei',
      chunks: ['\u001b[2K\u001b[1;31mcritical\u001b[0m found\u001b]0;title\u0007 \u001b[92mok\u001b[39m done \u001b[38;5;12mblue'],
    });
    expect(lines).toEqual([[
      { text: 'critical', className: 'text-destructive font-semibold' },
      { text: ' found ' },
      { text: 'ok', className: 'text-success' },
      { text: ' done ' },
      { text: 'blue' },
    ]]);
  });

  it('shows the last state of a line that is written again and again', () => {
    expect(plain({ command: 'wget', chunks: [' 10%\r 50%\r100%\r\nsaved\r\n'] })).toEqual(['100%', 'saved']);
  });

  it('shows the end of a long output, and says how much is missing', () => {
    const { lines, skipped } = read({ command: 'cat', chunks: [Array.from({ length: 620 }, (_, index) => `line ${index}`).join('\n')] });
    expect(lines).toHaveLength(500);
    expect(lines[0]).toEqual([{ text: 'line 120' }]);
    expect(skipped).toBe(120);
  });

  describe('of tools that are not the shell', () => {
    it.each([
      ['http_request', 'GET https://shop.lab/login', 'GET https://shop.lab/login'],
      ['python_session', 'python_session exec: count the forms', 'python session exec: count the forms'],
      ['file_read', 'file_read notes.md', 'file read notes.md'],
    ])('%s says what it was asked in its first line', (name, first, command) => {
      const fields = { name, chunks: [`${first}\n`, '200 OK\n', 'done\n'] };
      expect(read(fields).command).toBe(command);
      expect(plain(fields)).toEqual(['200 OK']);
    });

    it('is named when it wrote nothing down', () => {
      expect(read({ name: 'record_finding', chunks: [] }).command).toBe('record finding');
      expect(plain({ name: 'web_search', chunks: ['three results\n'] })).toEqual(['three results']);
    });
  });

  it.each([
    ['a time limit', { result: { ok: false, data: { timedOut: true, exitCode: 124 } } }, 'Stopped at its time limit.'],
    ['an exit code', { result: { ok: true, data: { exitCode: 2 } } }, 'Ended with code 2.'],
    ['an exit code of an older kind', { result: { data: { code: 1 } } }, 'Ended with code 1.'],
    ['an error in words', { status: 'error', result: { error: ' The target is out of scope. ' } }, 'The target is out of scope.'],
    ['an error object', { status: 'error', result: { error: { message: 'No route' } } }, 'No route'],
    ['an error without words', { status: 'error', result: undefined }, 'It did not work.'],
    ['nothing', { result: { ok: true, data: { exitCode: 0 } } }, null],
  ] as const)('says how it ended when there was %s', (_, fields, problem) => {
    expect(read({ command: 'x', ...fields } as Partial<ToolStreamState>).problem).toBe(problem);
  });
});
