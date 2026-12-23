export interface TranscriptMessage {
  id?: string;
  role: string;
  content?: string | null;
  timestamp?: number | string;
  createdAt?: number | string;
  toolName?: string | null;
  toolCallId?: string | null;
  metadata?: Record<string, unknown> | null;
}

export type TranscriptEntry =
  | { id: string; time: number; kind: 'text'; text: string }
  | { id: string; time: number; kind: 'step'; tool: string; subject: string; outcome: string | null; output: string };

type Fields = Record<string, unknown>;

const TOOLS: Array<[name: RegExp, words: string]> = [
  [/^submit_worker_result/u, 'Result'],
  [/shell/u, 'Command'],
  [/^python/u, 'Script'],
  [/^browser/u, 'Browser'],
  [/^http_|^authz_replay/u, 'Request'],
  [/^oob_/u, 'Callback'],
  [/^web_search/u, 'Search'],
  [/^file_/u, 'File'],
  [/worker/u, 'Another agent'],
  [/skill/u, 'Skill'],
  [/^persona_/u, 'Account'],
  [/repository|code_review/u, 'Code'],
  [/compliance|control/u, 'Control'],
  [/finding|disposition|validation|exposure/u, 'Risk'],
  [/asset|service|inventory|scan_artifact/u, 'Assets'],
  [/note/u, 'Note'],
  [/plan|todo|phase/u, 'Plan'],
  [/report|artifacts/u, 'Report'],
];
export const toolWords = (name: string): string => TOOLS.find(([tool]) => tool.test(name))?.[1] ?? 'Tool';

const OUTCOMES: Record<string, string> = {
  failed: 'Failed',
  blocked: 'Refused',
  skipped: 'Skipped',
  interrupted: 'Interrupted',
  awaiting_approval: 'Waits for approval',
};

const fields = (value: unknown): Fields => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Fields) : {});
const parse = (content: unknown): Fields => {
  if (typeof content !== 'string' || !content.trimStart().startsWith('{')) return {};
  try {
    return fields(JSON.parse(content));
  } catch {
    return {};
  }
};
const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');

const SUBJECTS = ['command', 'path', 'query', 'title', 'task', 'name', 'label', 'code', 'action'];
/** What a tool was asked, in one line: the command, the address, the file. */
const subjectOf = (asked: Fields): string => {
  const url = words(asked.url);
  const subject = url
    ? [words(asked.method) || words(asked.action), url].filter(Boolean).join(' ')
    : SUBJECTS.map((key) => words(asked[key])).find(Boolean) ?? '';
  return subject.split('\n', 1)[0]!.slice(0, 240);
};

/** What a tool said about how it went. */
const saidBy = (answer: Fields): string => words(answer.message) || words(answer.error);

/** The first line of an answer, if there is something to read in it. */
const firstLineOf = (output: string): string => {
  const line = output.split('\n', 1)[0]!.slice(0, 240);
  return /[\p{L}\p{N}]/u.test(line) ? line : '';
};

/** What a tool answered: what was printed or sent back, or else everything it said. */
const outputOf = (content: string): string => {
  const answer = parse(content);
  const data = answer.data === undefined ? answer : fields(answer.data);
  const printed = [data.stdout, data.stderr, data.result_repr].map(words).filter(Boolean);
  if (printed.length > 0) return printed.join('\n\n');
  if (data.status_code !== undefined) {
    const headers = Object.entries(fields(data.interesting_headers)).map(([name, value]) => `${name}: ${words(value)}`);
    return [`HTTP ${words(data.status_code)}`, ...headers, '', words(data.body_preview) || words(data.curl_error)].join('\n').trim();
  }
  const said = saidBy(answer);
  const details = Object.entries(data).filter(([name, value]) => !['ok', 'success', 'message'].includes(name) && value !== said);
  return [said, details.length > 0 ? JSON.stringify(Object.fromEntries(details), null, 2) : '']
    .filter(Boolean)
    .join('\n\n') || content;
};

/** What an agent wrote and did, first thing first. What it was told stays out. */
export const transcriptOf = (messages: TranscriptMessage[]): TranscriptEntry[] => {
  const calls = new Map<string, { name: string; asked: Fields }>();
  for (const { metadata } of messages) {
    for (const call of Array.isArray(metadata?.tool_calls) ? metadata.tool_calls : []) {
      const asked = fields(fields(call).function);
      calls.set(words(fields(call).id), { name: words(asked.name), asked: parse(asked.arguments) });
    }
  }

  return messages
    .flatMap((message, index): TranscriptEntry[] => {
      const text = message.content?.trim();
      if (!text || message.metadata?.visibility === 'internal') return [];
      const when = message.createdAt ?? message.timestamp ?? 0;
      const entry = { id: message.id ?? String(index), time: typeof when === 'number' ? when : Date.parse(when) };
      if (message.role === 'assistant') return [{ ...entry, kind: 'text', text }];
      if (message.role !== 'tool') return [];

      const receipt = fields(message.metadata?.toolExecution);
      const call = calls.get(message.toolCallId ?? '');
      const answer = parse(text);
      const output = outputOf(text);
      const name = words(message.toolName) || words(receipt.toolName) || (call?.name ?? '');
      return [{
        ...entry,
        kind: 'step',
        tool: toolWords(name),
        subject: subjectOf(call?.asked ?? {}) || subjectOf(fields(answer.data)) || subjectOf(answer) || firstLineOf(output) || name,
        outcome: OUTCOMES[words(receipt.outcome)] ?? null,
        output,
      }];
    })
    .sort((left, right) => left.time - right.time);
};
