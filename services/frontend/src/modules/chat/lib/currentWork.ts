const WORK: Array<[tool: RegExp, words: string]> = [
  [/^(shell_|wait_for_shell)/u, 'Running a command'],
  [/^python_/u, 'Running a script'],
  [/^browser_/u, 'Using the browser'],
  [/^http_/u, 'Sending requests'],
  [/^web_search/u, 'Searching the web'],
  [/^(spawn_worker|wait_for_worker)/u, 'Waiting for another agent'],
  [/^(report_|promote_|submit_|record_)/u, 'Writing down results'],
];

/** What an agent does now, from the tool it is using. */
export const currentWork = (streams: Record<string, { name: string; status: string }> | undefined): string => {
  const running = Object.values(streams ?? {}).find((stream) => stream.status === 'running');
  return WORK.find(([tool]) => running && tool.test(running.name))?.[1] ?? 'Working';
};
