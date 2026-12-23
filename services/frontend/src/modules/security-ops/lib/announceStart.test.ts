import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toastService } from '@shared/services/toastService';
import { announceStart } from './announceStart';

vi.mock('@shared/services/toastService', () => ({
  toastService: { success: vi.fn(), warning: vi.fn() },
}));

describe('announceStart', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([undefined, []])('says plainly that it started when nothing is left out (%s)', (warnings) => {
    announceStart('Assessment started', warnings);
    expect(toastService.success).toHaveBeenCalledWith('Assessment started', {});
    expect(toastService.warning).not.toHaveBeenCalled();
  });

  it('names everything the assessment leaves out, and keeps the way to it', () => {
    const action = { label: 'Open it', onClick: vi.fn() };
    announceStart(
      'Assessment started',
      [
        { code: 'targets_left_out', message: 'Left out, because nobody has verified it: new.example.com.' },
        { code: 'no_credentials', message: 'It runs without a login.' },
      ],
      { action },
    );
    expect(toastService.warning).toHaveBeenCalledWith('Assessment started', {
      action,
      description: 'Left out, because nobody has verified it: new.example.com. It runs without a login.',
    });
    expect(toastService.success).not.toHaveBeenCalled();
  });
});
