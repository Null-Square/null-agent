import type { ToolStreamState } from '@/types/chat';

/** A piece of a line, in the colour the program gave it. */
export interface ConsoleText {
  text: string;
  className?: string;
}

export interface ConsoleCommand {
  name: string;
  /** What was run or asked. */
  command: string;
  isRunning: boolean;
  lines: ConsoleText[][];
  /** Lines at the start that are not shown. */
  skipped: number;
  /** How it ended, when it did not end well. */
  problem: string | null;
}

const MAX_LINES = 500;

/** Colours keep their meaning, not their exact shade: the app has a light and a dark theme. */
const COLOURS: Record<string, string> = {
  30: 'text-muted-foreground',
  31: 'text-destructive',
  32: 'text-success',
  33: 'text-warning',
  90: 'text-muted-foreground',
  91: 'text-destructive',
  92: 'text-success',
  93: 'text-warning',
};

// eslint-disable-next-line no-control-regex
const COLOUR_CODES = /\u001b\[([0-9;]*)m/gu;
// Moving the cursor or clearing the line means nothing in a list of lines.
// eslint-disable-next-line no-control-regex
const OTHER_CODES = /\u001b\[[0-9;?]*[A-Za-ln-z]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/gu;

const coloured = (line: string): ConsoleText[] => {
  const parts: ConsoleText[] = [];
  let colour = '';
  let isBold = false;
  // `split` with a group gives texts and codes in turn.
  line.split(COLOUR_CODES).forEach((piece, index) => {
    if (index % 2 === 0) {
      const className = [colour, isBold ? 'font-semibold' : ''].filter(Boolean).join(' ');
      if (piece) parts.push(className ? { text: piece, className } : { text: piece });
      return;
    }
    for (const code of piece.split(';')) {
      if (code === '' || code === '0') {
        colour = '';
        isBold = false;
      } else if (code === '1') isBold = true;
      else if (/^(?:3|9)[0-79]$/u.test(code)) colour = COLOURS[code] ?? '';
    }
  });
  return parts;
};

const linesOf = (chunks: string[]): string[] => {
  const lines = chunks
    .join('')
    .replace(OTHER_CODES, '')
    .split('\n')
    // A program that draws a progress bar writes one line again and again. Only the last state counts.
    .map((line) => line.replace(/\r+$/u, '').split('\r').pop() ?? '');
  while (lines.length > 0 && !lines[lines.length - 1]!.trim()) lines.pop();
  return lines;
};

const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const problemOf = ({ status, result }: ToolStreamState): string | null => {
  if (status === 'running') return null;
  const answer = fields(result);
  const data = fields(answer.data ?? answer);
  if (data.timedOut === true) return 'Stopped at its time limit.';
  const code = data.exitCode ?? data.code;
  if (typeof code === 'number' && code !== 0) return `Ended with code ${code}.`;
  if (status !== 'error') return null;
  const error = typeof answer.error === 'string' ? answer.error : fields(answer.error).message;
  return typeof error === 'string' && error.trim() ? error.trim() : 'It did not work.';
};

const inWords = (name: string): string => name.replace(/_/gu, ' ');

/** What was asked, and what came back. */
const read = ({ name, command, chunks }: ToolStreamState): { command: string; output: string[] } => {
  const output = linesOf(chunks);
  if (command?.trim()) return { command: command.trim(), output };
  // Every tool except the shell writes down what it was asked first, and how it went last.
  const [asked = ''] = output;
  const isAsked = asked.startsWith(name) || /^[A-Z]+ https?:/u.test(asked);
  if (isAsked) output.shift();
  if (/^(?:done|error)$/u.test(output[output.length - 1] ?? '')) output.pop();
  return { command: isAsked ? asked.replace(name, inWords(name)) : inWords(name), output };
};

/** What an agent ran and what was printed, the latest at the end. Of each tool, only the last use is kept. */
export const consoleCommands = (streams: Record<string, ToolStreamState>): ConsoleCommand[] =>
  Object.values(streams)
    .sort((left, right) => left.lastUpdated - right.lastUpdated)
    .map((stream) => {
      const { command, output } = read(stream);
      const shown = output.slice(-MAX_LINES);
      return {
        name: stream.name,
        command,
        isRunning: stream.status === 'running',
        lines: shown.map(coloured),
        skipped: output.length - shown.length,
        problem: problemOf(stream),
      };
    });
