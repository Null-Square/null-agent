import { describe, expect, it } from 'vitest';
import { currentWork } from './currentWork';

describe('currentWork', () => {
  it('names what the running tool does', () => {
    expect(currentWork({
      shell_run: { name: 'shell_run', status: 'completed' },
      browser_action: { name: 'browser_action', status: 'running' },
    })).toBe('Using the browser');
  });

  it('claims nothing about a tool it does not know, or when none runs', () => {
    expect(currentWork({ odd_tool: { name: 'odd_tool', status: 'running' } })).toBe('Working');
    expect(currentWork({ shell_run: { name: 'shell_run', status: 'completed' } })).toBe('Working');
    expect(currentWork(undefined)).toBe('Working');
  });
});
