const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');

/** How long a command may take to clean up after itself before it is killed. */
const KILL_AFTER_MS = 5_000;
/** How long to wait for output that something in the background still holds on to. As Docker does it. */
const OUTPUT_LINGERS_MS = 2_000;

/** By request: the commands whose result somebody is waiting for. */
const running = new Map();

const environmentWith = (extra) => {
  const environment = { ...process.env, ...extra };
  // The runner's own access to Null AI is none of a command's business.
  delete environment.TOKEN;
  return environment;
};

const signal = (shell, name) => {
  try {
    process.kill(-shell.pid, name);
  } catch {
    // Nothing of it is left.
  }
};

/** Ends a command and everything it started. One that is only about to start does not start. */
const endCommand = (requestId) => {
  const command = running.get(requestId);
  if (!command) return;
  command.ended = true;
  if (!command.shell) return;
  signal(command.shell, 'SIGTERM');
  setTimeout(() => signal(command.shell, 'SIGKILL'), KILL_AFTER_MS).unref();
};

const endAllCommands = () => {
  for (const requestId of running.keys()) endCommand(requestId);
};

/** Resolves to the exit code when the shell has ended and its output was handed on. */
const waitFor = (shell, { onStdout, onStderr }) =>
  new Promise((resolve, reject) => {
    let finished = false;
    const relay = async (stream, onChunk) => {
      // The next chunk is read when this one was taken: a slow connection slows down the command.
      for await (const chunk of stream.setEncoding('utf8')) {
        if (!finished) await onChunk(chunk);
      }
    };
    const output = Promise.allSettled([relay(shell.stdout, onStdout), relay(shell.stderr, onStderr)]);

    shell.once('error', reject);
    shell.once('exit', async (code) => {
      await Promise.race([output, sleep(OUTPUT_LINGERS_MS)]);
      finished = true;
      resolve(code ?? 1);
    });
  });

/**
 * Runs a command in the folder that `prepare` returns.
 * Resolves to its exit code, and whether it was cut off because it took longer than `timeoutMs`.
 */
const runCommand = async (requestId, text, { prepare, env, timeoutMs, onStdout, onStderr }) => {
  const command = { shell: null, ended: false };
  running.set(requestId, command);
  let timedOut = false;
  let timer = null;
  try {
    const cwd = await prepare();
    if (command.ended) return { code: 1, timedOut };
    command.shell = spawn('bash', ['-lc', text], {
      cwd,
      env: environmentWith(env),
      stdio: ['ignore', 'pipe', 'pipe'],
      // Its own process group, so that it can be ended together with what it starts.
      detached: true,
    });
    if (timeoutMs) {
      timer = setTimeout(() => {
        timedOut = true;
        endCommand(requestId);
      }, timeoutMs);
    }
    const code = await waitFor(command.shell, { onStdout, onStderr });
    return { code, timedOut };
  } finally {
    clearTimeout(timer);
    running.delete(requestId);
  }
};

module.exports = { endAllCommands, endCommand, runCommand };
