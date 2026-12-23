import type { CellIconName } from '@null-ai/design-tokens/ui';

export type ScopeAssistantTask = {
  id: string;
  /** Names the place the question is about. */
  icon: CellIconName;
  title: string;
  prompt: string;
};

/** Questions worth asking about a scope, one click away. */
export const SCOPE_ASSISTANT_TASKS: ScopeAssistantTask[] = [
  {
    id: 'scope_overview',
    icon: 'scope',
    title: 'Overview of this scope',
    prompt: 'Give me a short overview of this scope: its targets and whether they are verified, its rules, what happened recently, and the biggest gaps.',
  },
  {
    id: 'explain_risks',
    icon: 'findings',
    title: 'Explain the open risks',
    prompt: 'Explain the open risks of this scope in plain language, and tell me which ones matter most.',
  },
  {
    id: 'prioritize_fixes',
    icon: 'threat',
    title: 'What to fix first',
    prompt: 'Put the fixes for this scope in order: how urgent each one is, what it prevents, and what the next step is.',
  },
  {
    id: 'latest_assessment',
    icon: 'runs',
    title: 'The latest assessment',
    prompt: 'Summarize the latest assessment of this scope: what is new since the one before, and what still needs attention.',
  },
  {
    id: 'exposures',
    icon: 'exposures',
    title: 'Known vulnerabilities to check',
    prompt: 'Which of the known vulnerabilities that may affect this scope are worth checking with an assessment, and why?',
  },
  {
    id: 'compliance_gaps',
    icon: 'compliance',
    title: 'Missing compliance evidence',
    prompt: 'Which compliance controls of this scope still need evidence, and what would satisfy each of them?',
  },
  {
    id: 'coverage',
    icon: 'assets',
    title: 'What was not tested yet',
    prompt: 'Which assets of this scope have not been tested recently, and where are the biggest gaps?',
  },
  {
    id: 'next_assessment',
    icon: 'pentest',
    title: 'What to test next',
    prompt: 'From what is known about this scope, suggest a goal for the next assessment and say why it is the most useful one.',
  },
  {
    id: 'summary',
    icon: 'reports',
    title: 'Summary for management',
    prompt: 'Write a short summary of this scope for management: where it stands, the most serious open risks, and what is being done about them.',
  },
];
