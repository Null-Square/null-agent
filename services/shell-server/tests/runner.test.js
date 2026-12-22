const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { WebSocketServer } = require('ws');
const { version } = require('../package.json');

const until = async (condition, what, timeoutMs = 8_000) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await condition();
    if (result) return result;
    if (Date.now() > deadline) throw new Error(`Waited in vain until ${what}`);
    await sleep(20);
  }
};

/** A process that ended counts as gone even while nobody has collected its exit code (state Z). */
const isAlive = (pid) => {
  const { stdout } = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  return stdout.trim() !== '' && !stdout.trim().startsWith('Z');
};

/** A Null AI server as far as the runner sees it, and a runner that signs in to it. */
const setup = async (t, { refuseWith, serverOptions, env } = {}) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'runner-'));
  const server = http.createServer();
  const wss = new WebSocketServer({ noServer: true, ...serverOptions });
  const state = { connections: [], attempts: [], refuseWith };
  server.on('upgrade', (request, socket, head) => {
    state.attempts.push(request);
    if (state.refuseWith) {
      const { status, text } = state.refuseWith;
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: ${text.length}\r\n\r\n${text}`);
      return;
    }
    wss.handleUpgrade(request, socket, head, (connection) => {
      state.connections.push(connection);
      state.onConnection?.(connection);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const runner = spawn(process.execPath, [path.join(__dirname, '../src/index.js')], {
    env: {
      ...process.env,
      TOKEN: 'nsr_secret',
      API_URL: `http://127.0.0.1:${server.address().port}/`,
      WORKSPACE_ROOT: path.join(root, 'workspaces'),
      RECONNECT_INITIAL_DELAY_MS: '20',
      RECONNECT_MAX_DELAY_MS: '100',
      ...env,
    },
  });
  let log = '';
  runner.stdout.setEncoding('utf8').on('data', (chunk) => { log += chunk; });
  runner.stderr.setEncoding('utf8').on('data', (chunk) => { log += chunk; });

  t.after(async () => {
    runner.kill('SIGKILL');
    for (const connection of state.connections) connection.terminate();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const connected = (count = 1) => until(() => state.connections[count - 1], `the runner connects (${count})`);

  /** Asks the runner for something and collects its answers up to one of the types in `last`. */
  const ask = (message, last) => new Promise((resolve) => {
    const connection = state.connections.at(-1);
    const requestId = message.requestId ?? randomUUID();
    const answers = [];
    const listen = (raw) => {
      const answer = JSON.parse(raw.toString());
      if (answer.requestId !== requestId) return;
      answers.push(answer);
      if (![...last, 'error'].includes(answer.type)) return;
      connection.off('message', listen);
      resolve(answers);
    };
    connection.on('message', listen);
    connection.send(JSON.stringify({ sessionId: 'session-1', ...message, requestId }));
  });

  const exec = async (command, options = {}) => {
    const answers = await ask({ type: 'exec', command, ...options }, ['exit']);
    const textOf = (type) => answers.filter((answer) => answer.type === type).map((answer) => answer.data).join('');
    return { ...answers.at(-1), stdout: textOf('stdout'), stderr: textOf('stderr') };
  };

  /** Starts a command that itself starts something, and returns the process ids of both. */
  const startLongCommand = async (requestId) => {
    const pidFile = path.join(root, 'workspaces', 'session-1', 'pids');
    state.connections.at(-1).send(JSON.stringify({
      type: 'exec',
      requestId,
      sessionId: 'session-1',
      command: '(while true; do sleep 1; done) & echo $$ $! > pids.new; mv pids.new pids; wait',
    }));
    const text = await until(() => fs.readFile(pidFile, 'utf8').catch(() => null), 'the command runs');
    const pids = text.trim().split(' ').map(Number);
    assert.equal(pids.filter(isAlive).length, 2);
    return pids;
  };

  return { root, runner, state, connected, ask, exec, startLongCommand, readLog: () => log };
};

const allEnded = (pids) => until(() => !pids.some(isAlive), 'the command and what it started have ended');

test('introduces itself to the server', async (t) => {
  const { state, connected } = await setup(t);
  await connected();
  const { url, headers } = state.attempts[0];
  assert.equal(url, '/api/app/runner-agent/connect');
  assert.equal(headers.authorization, 'Bearer nsr_secret');
  assert.equal(headers['x-runner-version'], version);
  assert.equal(headers['x-runner-protocol-version'], '2');
  for (const capability of ['exec', 'exec_cancel', 'session_init', 'session_destroy', 'file_stat', 'browser_action']) {
    assert.ok(headers['x-runner-capabilities'].split(',').includes(capability), capability);
  }
});

test('runs commands in the workspace of the assessment', async (t) => {
  const { root, connected, exec } = await setup(t);
  await connected();

  await t.test('and hands over output and exit code', async () => {
    const result = await exec('pwd; echo problem >&2; exit 3', { workspaceKey: 'run-1' });
    assert.equal(result.stdout.trim(), path.join(root, 'workspaces', 'run-1'));
    assert.equal(result.stderr.trim(), 'problem');
    assert.equal(result.code, 3);
    assert.equal(result.timedOut, false);
  });

  await t.test('with a shell that understands what agents write', async () => {
    const result = await exec('if [[ "abc" == a* ]]; then printf "%s," {1..3}; fi');
    assert.equal(result.stdout, '1,2,3,');
  });

  await t.test('without breaking characters that arrive in two parts', async () => {
    const result = await exec('printf "\\xe2\\x82"; sleep 0.2; printf "\\xac 5"');
    assert.equal(result.stdout, '€ 5');
  });

  await t.test('in full, however much a command prints', async () => {
    const result = await exec('head -c 3000000 /dev/zero | tr "\\0" x');
    assert.equal(result.stdout.length, 3_000_000);
  });

  await t.test('without telling them the token of the runner', async () => {
    const result = await exec('env', { env: { GIVEN: 'yes' } });
    assert.match(result.stdout, /^GIVEN=yes$/m);
    assert.doesNotMatch(result.stdout, /nsr_secret/);
  });

  await t.test('and does not hang when one asks a question', async () => {
    const result = await exec('read -r answer; echo "answer: $answer"', { timeoutMs: 5_000 });
    assert.equal(result.stdout.trim(), 'answer:');
    assert.equal(result.timedOut, false);
  });

  await t.test('and does not wait for what they leave in the background', async () => {
    const startedAt = Date.now();
    const result = await exec('sleep 30 & echo $!');
    assert.ok(Date.now() - startedAt < 10_000);
    process.kill(Number(result.stdout), 'SIGKILL');
  });

  await t.test('and says why one could not run', async () => {
    const result = await exec('true', { workspaceKey: '../elsewhere' });
    assert.equal(result.type, 'error');
    assert.equal(result.message, 'Invalid workspace key');
  });
});

test('ends a command that takes too long, with everything it started', async (t) => {
  const { connected, exec } = await setup(t);
  await connected();
  const result = await exec('echo $$; (sleep 60; echo never) & echo $!; wait', { timeoutMs: 500 });
  assert.equal(result.type, 'exit');
  assert.equal(result.timedOut, true);
  await allEnded(result.stdout.trim().split('\n').map(Number));
});

test('ends a command the server cancels, with everything it started', async (t) => {
  const { state, connected, ask, startLongCommand } = await setup(t);
  await connected();
  const pids = await startLongCommand('request-1');

  const exited = ask({ type: 'exec_cancel', requestId: 'request-1' }, ['exit']);
  await allEnded(pids);
  await exited;

  // One that was only about to start does not start.
  const marker = 'started-anyway';
  const connection = state.connections[0];
  connection.send(JSON.stringify({ type: 'exec', requestId: 'request-2', sessionId: 'session-1', command: `touch ${marker}` }));
  await ask({ type: 'exec_cancel', requestId: 'request-2' }, ['exit']);
  const [stat] = await ask({ type: 'file_stat', path: marker }, ['file_stat_result']);
  assert.equal(stat.exists, false);
});

test('ends all commands when the connection breaks, and signs in again', async (t) => {
  const { state, connected, exec, startLongCommand } = await setup(t);
  await connected();
  const pids = await startLongCommand('request-1');

  state.connections[0].terminate();

  await allEnded(pids);
  await connected(2);
  assert.equal((await exec('echo back')).stdout.trim(), 'back');
});

test('takes a request that arrives together with the handshake', async (t) => {
  const { state } = await setup(t);
  const answered = new Promise((resolve) => {
    state.onConnection = (connection) => {
      connection.on('message', (raw) => resolve(JSON.parse(raw.toString())));
      connection.send(JSON.stringify({ type: 'session_init', requestId: 'first', sessionId: 'session-1' }));
    };
  });
  assert.equal((await answered).type, 'session_init_ack');
});

test('notices a server that fell silent', async (t) => {
  const { state, connected } = await setup(t, {
    serverOptions: { autoPong: false },
    env: { HEARTBEAT_INTERVAL_MS: '100' },
  });
  await connected(2);
  assert.ok(state.attempts.length >= 2);
});

test('stays connected to a server that answers', async (t) => {
  const { state, connected } = await setup(t, { env: { HEARTBEAT_INTERVAL_MS: '50' } });
  await connected();
  await sleep(600);
  assert.equal(state.attempts.length, 1);
});

test('stays away when another runner took its place', async (t) => {
  const { runner, state, connected, readLog } = await setup(t);
  await connected();
  state.connections[0].close(4000, 'Another runner signed in with this token');

  await until(() => readLog().includes('Every runner needs a token of its own'), 'the log says why');
  await sleep(500);
  assert.equal(state.attempts.length, 1);
  assert.equal(runner.exitCode, null);
});

test('says that its token is not valid, and keeps trying', async (t) => {
  const { state, readLog } = await setup(t, { refuseWith: { status: '401 Unauthorized', text: 'Invalid runner token' } });
  await until(() => state.attempts.length >= 2, 'the runner tries again');
  const entry = JSON.parse(readLog().split('\n')[0]);
  assert.equal(entry.level, 'error');
  assert.equal(entry.status, 401);
  assert.equal(entry.reason, 'Invalid runner token');
  assert.match(entry.message, /start the runner again with the command shown on its page/);

  state.refuseWith = null;
  await until(() => readLog().includes('"Connected"'), 'the runner is let in');
});

test('says so when its token stops being valid', async (t) => {
  const { state, connected, readLog } = await setup(t);
  await connected();
  state.connections[0].close(4001, 'This token is no longer valid');
  await until(() => readLog().includes('The token of this runner is not valid'), 'the log says why');
  await connected(2);
});

test('hands over files of a workspace and nothing else', async (t) => {
  const { root, connected, ask } = await setup(t);
  await connected();
  const folder = path.join(root, 'workspaces', 'session-1');
  const one = async (message, type) => (await ask(message, [type])).at(-1);

  assert.equal((await one({ type: 'session_init' }, 'session_init_ack')).type, 'session_init_ack');
  const text = 'Grüße aus dem Büro';
  await one({ type: 'file_write', path: 'notes/hello.txt', content: text }, 'file_write_ack');
  assert.equal(await fs.readFile(path.join(folder, 'notes/hello.txt'), 'utf8'), text);
  await one({ type: 'file_write', path: 'raw.bin', content: 'AAEC/w==', contentEncoding: 'base64' }, 'file_write_ack');
  assert.deepEqual([...await fs.readFile(path.join(folder, 'raw.bin'))], [0, 1, 2, 255]);

  const read = async (message) => {
    const answer = await one({ type: 'file_read', ...message }, 'file_read_result');
    return answer.contentBase64 === undefined ? answer.message : Buffer.from(answer.contentBase64, 'base64').toString();
  };
  assert.equal(await read({ path: 'notes/hello.txt' }), text);
  assert.equal(await read({ path: '/notes/hello.txt', maxBytes: 2 }), 'Gr');
  assert.match(await read({ path: 'missing.txt' }), /ENOENT/);
  assert.equal(await read({ path: 'notes' }), 'Not a file');
  assert.equal(await read({ path: '../session-2/secret.txt' }), 'Path escapes workspace');
  assert.equal(await read({ path: '' }), 'path is required');

  const file = await fs.open(path.join(folder, 'huge.bin'), 'w');
  await file.truncate(65 * 1024 * 1024);
  await file.close();
  assert.match(await read({ path: 'huge.bin' }), /too large to transfer: 65MB, the limit is 64MB/);
  assert.equal((await read({ path: 'huge.bin', maxBytes: 10 })).length, 10);

  const stat = await one({ type: 'file_stat', path: 'raw.bin' }, 'file_stat_result');
  assert.deepEqual([stat.exists, stat.isFile, stat.sizeBytes], [true, true, 4]);
  assert.equal((await one({ type: 'file_stat', path: 'missing' }, 'file_stat_result')).exists, false);

  await fs.symlink('/etc/passwd', path.join(folder, 'notes/link'));
  const artifacts = await ask({ type: 'artifact_request', paths: ['notes', 'raw.bin', 'huge.bin', 'missing'] }, ['artifact_done']);
  assert.deepEqual(
    artifacts.map(({ type, path: name }) => [type, name]),
    [['artifact', 'notes/hello.txt'], ['artifact', 'raw.bin'], ['artifact_done', undefined]],
  );
  assert.equal(Buffer.from(artifacts[0].content, 'base64').toString(), text);
});

test('removes the workspace of a session, but not one that others share', async (t) => {
  const { root, connected, ask } = await setup(t);
  await connected();
  const exists = (key) => fs.access(path.join(root, 'workspaces', key)).then(() => true, () => false);
  await ask({ type: 'session_init' }, ['session_init_ack']);
  await ask({ type: 'session_init', workspaceKey: 'run-1' }, ['session_init_ack']);

  await ask({ type: 'session_destroy' }, ['session_destroy_ack']);
  await ask({ type: 'session_destroy', workspaceKey: 'run-1' }, ['session_destroy_ack']);

  assert.equal(await exists('session-1'), false);
  assert.equal(await exists('run-1'), true);
});

test('says goodbye when it is stopped', async (t) => {
  const { runner, state, connected } = await setup(t);
  await connected();
  const code = new Promise((resolve) => state.connections[0].once('close', resolve));
  const exited = new Promise((resolve) => runner.once('exit', resolve));
  runner.kill('SIGTERM');
  assert.equal(await code, 1000);
  assert.equal(await exited, 0);
});

test('does not start without a token', async () => {
  const runner = spawn(process.execPath, [path.join(__dirname, '../src/index.js')], {
    env: { PATH: process.env.PATH, API_URL: 'http://127.0.0.1:1' },
  });
  let log = '';
  runner.stdout.on('data', (chunk) => { log += chunk; });
  assert.equal(await new Promise((resolve) => runner.once('close', resolve)), 1);
  assert.match(log, /TOKEN and API_URL are required/);
});
