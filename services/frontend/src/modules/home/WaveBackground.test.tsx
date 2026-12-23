import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WaveBackground } from './WaveBackground';

const mocks = vi.hoisted(() => ({ draw: vi.fn(), theme: 'dark' }));

vi.mock('./drawWaves', () => ({ drawWaves: mocks.draw }));
vi.mock('@shared/contexts/ThemeContext', () => ({ useTheme: () => ({ theme: mocks.theme }) }));

const wantsLessMotion = (isWanted: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: isWanted && query.includes('reduce') }));

describe('WaveBackground', () => {
  beforeEach(() => {
    mocks.draw.mockReset();
    mocks.theme = 'dark';
    wantsLessMotion(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('moves, and is drawn anew for the other theme', async () => {
    const stop = vi.fn();
    mocks.draw.mockReturnValue(stop);
    const { rerender, unmount } = render(<WaveBackground />);
    await vi.waitFor(() => expect(mocks.draw).toHaveBeenCalledWith(expect.any(HTMLElement), true));
    expect(screen.queryByTestId('still-background')).toBeNull();

    mocks.theme = 'light';
    rerender(<WaveBackground />);
    expect(stop).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(mocks.draw).toHaveBeenLastCalledWith(expect.any(HTMLElement), false));

    unmount();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('stands still where the browser cannot draw it', async () => {
    mocks.draw.mockReturnValue(null);
    render(<WaveBackground />);
    expect(await screen.findByTestId('still-background')).toBeInTheDocument();
  });

  it('stands still when drawing fails', async () => {
    mocks.draw.mockImplementation(() => {
      throw new Error('context lost');
    });
    render(<WaveBackground />);
    expect(await screen.findByTestId('still-background')).toBeInTheDocument();
  });

  it('stands still for someone who asked for less motion', () => {
    wantsLessMotion(true);
    render(<WaveBackground />);
    expect(screen.getByTestId('still-background')).toBeInTheDocument();
    expect(mocks.draw).not.toHaveBeenCalled();
  });
});
