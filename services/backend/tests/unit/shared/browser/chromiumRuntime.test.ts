import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const puppeteer = vi.hoisted(() => ({
  launch: vi.fn(),
  defaultArgs: vi.fn((options: { args: string[] }) => ['--headless', ...options.args]),
  executablePath: vi.fn(() => '/cache/chrome'),
}));
vi.mock('puppeteer', () => ({ default: puppeteer }));
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
  chown: vi.fn().mockResolvedValue(undefined),
}));

type Launch = { executablePath?: string; args: string[]; env: Record<string, string>; userDataDir: string; pipe: boolean };
const launches = () => puppeteer.launch.mock.calls.map(([options]) => options as Launch);
const browser = { close: vi.fn() };

/** A fresh copy, because the module remembers the way that worked. */
const launchChromium = async (prefix = 'nullai-test') => {
  vi.resetModules();
  const runtime = await import('@/shared/browser/chromiumRuntime');
  return { ...(await runtime.launchChromium(prefix)), again: () => runtime.launchChromium(prefix) };
};

describe('launchChromium', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    puppeteer.launch.mockResolvedValue(browser);
    browser.close.mockResolvedValue(undefined);
    vi.stubEnv('PUPPETEER_EXECUTABLE_PATH', '/opt/chromium');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('gives the browser none of the keys and passwords of this process', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://user:secret@db/app');
    vi.stubEnv('OPENAI_API_KEY', 'sk-secret');
    vi.stubEnv('PATHOLOGICAL', 'not the path');
    vi.stubEnv('TZ', 'UTC');
    const { close } = await launchChromium();
    const { env, userDataDir } = launches()[0]!;
    expect(JSON.stringify(env)).not.toMatch(/secret|not the path/u);
    expect(env).toMatchObject({ PATH: process.env.PATH, TZ: 'UTC', HOME: path.dirname(userDataDir), TMPDIR: path.dirname(userDataDir) });
    await close();
  });

  it('gives each browser a home of its own and removes it at the end', async () => {
    const one = await launchChromium();
    const two = await one.again();
    const homes = launches().map(({ env }) => env.HOME!);
    expect(new Set(homes).size).toBe(2);
    await mkdir(path.join(homes[0]!, 'profile'), { recursive: true });
    await writeFile(path.join(homes[0]!, 'profile', 'Cookies'), 'x');
    await one.close();
    await two.close();
    expect(browser.close).toHaveBeenCalledTimes(2);
    expect(homes.some((home) => existsSync(home))).toBe(false);
  });

  it('opens no debugging port that other programs could use', async () => {
    const { close } = await launchChromium();
    expect(launches()[0]).toMatchObject({ pipe: true });
    await close();
  });

  describe('as an ordinary user', () => {
    beforeEach(() => {
      vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue(1000);
    });

    it("uses Chromium's own sandbox", async () => {
      const { close } = await launchChromium();
      expect(launches()).toHaveLength(1);
      expect(launches()[0]!.executablePath).toBe('/opt/chromium');
      expect(launches()[0]!.args).not.toContain('--no-sandbox');
      await close();
    });

    it('goes without it only where it cannot start, and remembers that', async () => {
      puppeteer.launch.mockRejectedValueOnce(new Error('No usable sandbox!'));
      const { close, again } = await launchChromium();
      expect(launches().map(({ args }) => args.includes('--no-sandbox'))).toEqual([false, true]);
      const second = await again();
      expect(launches()).toHaveLength(3);
      expect(launches()[2]!.args).toContain('--no-sandbox');
      await close();
      await second.close();
    });

    it('says why the browser does not start, and leaves nothing behind', async () => {
      puppeteer.launch.mockRejectedValue(new Error('Browser was not found'));
      await expect(launchChromium()).rejects.toThrow('Browser was not found');
      expect(launches().some(({ env }) => existsSync(env.HOME!))).toBe(false);
    });
  });

  describe.runIf(existsSync('/usr/bin/setpriv'))('as root, like in the Docker image', () => {
    beforeEach(() => {
      vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue(0);
    });

    it('starts the browser as nobody', async () => {
      const { close } = await launchChromium();
      const [{ executablePath, args }] = launches() as [Launch];
      expect(executablePath).toBe('/usr/bin/setpriv');
      expect(args.slice(0, 5)).toEqual(['--reuid=65534', '--regid=65534', '--clear-groups', '--no-new-privs', '/opt/chromium']);
      expect(args).not.toContain('--no-sandbox');
      await close();
    });

    it('still as nobody where Docker withholds the sandbox, and as root only if nothing else starts', async () => {
      puppeteer.launch.mockRejectedValueOnce(new Error('No usable sandbox!')).mockRejectedValueOnce(new Error('no'));
      const { close } = await launchChromium();
      expect(launches().map(({ executablePath, args }) => [executablePath, args.includes('--no-sandbox')])).toEqual([
        ['/usr/bin/setpriv', false],
        ['/usr/bin/setpriv', true],
        ['/opt/chromium', true],
      ]);
      await close();
    });
  });
});
