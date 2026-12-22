import { chown, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Browser } from 'puppeteer';
import { logger } from '@/shared/logger';

/** Debian's Chromium, as in the Docker image. Elsewhere Puppeteer uses the browser it brought along. */
const chromiumPath = (): string | undefined =>
  process.env.PUPPETEER_EXECUTABLE_PATH?.trim()
  || ['/usr/bin/chromium'].find((candidate) => existsSync(candidate));

/** The browser gets what it needs to start, never the keys and passwords this process was given. */
const NEEDED_ENVIRONMENT =
  /^(?:PATH|LANG|LANGUAGE|LC_\w+|TZ|FONTCONFIG_\w+|SYSTEMROOT|SYSTEMDRIVE|WINDIR|PROGRAMDATA|PROGRAMFILES.*|LOCALAPPDATA|USERPROFILE)$/iu;

const environment = (home: string): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] =>
      NEEDED_ENVIRONMENT.test(entry[0]) && entry[1] !== undefined),
  ),
  HOME: home,
  XDG_CONFIG_HOME: path.join(home, 'config'),
  XDG_CACHE_HOME: path.join(home, 'cache'),
  TMPDIR: home,
  TEMP: home,
  TMP: home,
});

const SETPRIV = '/usr/bin/setpriv';
/** `nobody`, which owns nothing here and may not use the Docker socket. */
const NOBODY = 65534;

interface Protection {
  /** Not as root, which this process is in the Docker image. */
  stepDown: boolean;
  /** Chromium's own sandbox. It needs user namespaces, which Docker withholds from containers. */
  sandbox: boolean;
}

/**
 * From the best protected way to start to the least. The pages show what targets answered, screenshots
 * included, so a hole in one of Chromium's parsers must not hand over this process.
 */
const protections = (): Protection[] => {
  if (process.getuid?.() !== 0) return [{ stepDown: false, sandbox: true }, { stepDown: false, sandbox: false }];
  // Chromium refuses to start as root with its sandbox.
  const asRoot = { stepDown: false, sandbox: false };
  return existsSync(SETPRIV)
    ? [{ stepDown: true, sandbox: true }, { stepDown: true, sandbox: false }, asRoot]
    : [asRoot];
};

const start = async (home: string, { stepDown, sandbox }: Protection): Promise<Browser> => {
  const { default: puppeteer } = await import('puppeteer');
  const args = ['--disable-dev-shm-usage', '--disable-gpu', ...(sandbox ? [] : ['--no-sandbox'])];
  const options = {
    headless: true,
    // The debugging channel of a pipe is reachable for this process only, that of a port for all others.
    pipe: true,
    env: environment(home),
    userDataDir: path.join(home, 'profile'),
  };
  if (!stepDown) return puppeteer.launch({ ...options, args, executablePath: chromiumPath() });

  await chown(home, NOBODY, NOBODY);
  return puppeteer.launch({
    ...options,
    executablePath: SETPRIV,
    ignoreDefaultArgs: true,
    args: [
      `--reuid=${NOBODY}`, `--regid=${NOBODY}`, '--clear-groups', '--no-new-privs',
      chromiumPath() ?? await puppeteer.executablePath(),
      ...await puppeteer.defaultArgs({ ...options, args }),
    ],
  });
};

/** The way that worked, so that the next browser starts at once. */
let known: Protection | undefined;

export interface RunningChromium {
  browser: Browser;
  /** Ends the browser and removes what it wrote. */
  close: () => Promise<void>;
}

/** Starts a browser with a home of its own. Whoever starts it closes it. */
export const launchChromium = async (prefix: string): Promise<RunningChromium> => {
  const home = await mkdtemp(path.join(tmpdir(), `${prefix}-`));
  const removeHome = () => rm(home, { recursive: true, force: true, maxRetries: 3 });
  const attempts = known ? [known] : protections();
  let failure: unknown;
  for (const protection of attempts) {
    try {
      const browser = await start(home, protection);
      if (!known) {
        known = protection;
        logger.info({ scope: 'chromium', ...protection }, 'Chromium starts');
      }
      return {
        browser,
        close: async () => {
          try {
            await browser.close();
          } finally {
            await removeHome();
          }
        },
      };
    } catch (error) {
      failure = error;
    }
  }
  await removeHome();
  throw failure;
};
