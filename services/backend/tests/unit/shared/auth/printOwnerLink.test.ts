import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { formatOwnerLinkMessage, printOwnerLink } from '@/shared/auth/printOwnerLink';

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'null-ai-print-link-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('printOwnerLink', () => {
  it('formats and prints the owner link using NULL_AI_HOME and NULL_AI_APP_URL', () => {
    const home = tempDir();
    const env: NodeJS.ProcessEnv = {
      NULL_AI_HOME: home,
      NULL_AI_APP_URL: 'http://localhost:8080',
    };

    const message = formatOwnerLinkMessage(env);
    expect(message).toContain('Open this link once in your browser:');
    expect(message).toMatch(/http:\/\/localhost:8080\/#key=[A-Za-z0-9_-]{43}/);
    expect(message).toContain(path.join(home, 'owner-key'));

    const chunks: string[] = [];
    printOwnerLink(env, (text) => chunks.push(text));
    expect(chunks.join('')).toBe(message);
  });
});
