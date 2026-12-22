const fs = require('node:fs/promises');
const os = require('node:os');
const { setTimeout: sleep } = require('node:timers/promises');
const WebSocket = require('ws');
const { version } = require('../package.json');
const { cleanupSession, performBrowserAction, shutdownBrowserSessions } = require('./browserSessionManager');
const { endAllCommands, endCommand, runCommand } = require('./commands');
const workspaces = require('./workspaces');

/**
 * The private runner. It signs in to a Null AI server and does what the server asks for: run commands,
 * hand over files, drive a browser. Nobody connects to the runner; it opens the only connection itself.
 */

const { TOKEN, API_URL } = process.env;
const HEARTBEAT_INTERVAL_MS = Number(process.env.HEARTBEAT_INTERVAL_MS || 30_000);
const SILENT_FOR_MS = 2.5 * HEARTBEAT_INTERVAL_MS;
const RECONNECT_INITIAL_DELAY_MS = Number(process.env.RECONNECT_INITIAL_DELAY_MS || 2_000);
const RECONNECT_MAX_DELAY_MS = Number(process.env.RECONNECT_MAX_DELAY_MS || 60_000);
const HANDSHAKE_TIMEOUT_MS = 30_000;

const PROTOCOL_VERSION = 2;
const CAPABILITIES = [
  'exec',
  'exec_cancel',
  'file_read',
  'file_write',
  'artifact_request',
  'session_init',
  'session_destroy',
  'file_stat',
  'browser_action',
  'browser_screenshot',
  'browser_network',
  'browser_state',
  'browser_evidence_bundle',
  'browser_trace',
  'workspace_key',
];

/** Why the server ended the connection (RunnerConnectionRegistry.ts in the backend). */
const CLOSED_REPLACED = 4000;
const CLOSED_REVOKED = 4001;
const TOKEN_NOT_VALID =
  'The token of this runner is not valid. If it was replaced, start the runner again with the command shown on its page in Null AI. If the runner was deleted there, remove this container.';

const log = (level, message, fields = {}) => {
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, message, ...fields }));
};

if (!TOKEN || !API_URL) {
  log('error', 'TOKEN and API_URL are required');
  process.exit(1);
}

const address = `${API_URL.replace(/\/+$/, '').replace(/^http/, 'ws')}/api/app/runner-agent/connect`;

const send = (socket, payload) =>
  new Promise((resolve) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload), () => resolve());
    else resolve();
  });

// ---------------------------------------------------------------------------------------------------
// What the server can ask for. Each one answers with `answer`; an error it throws is the answer too.
// ---------------------------------------------------------------------------------------------------

const workspaceOf = (message) => workspaces.openWorkspace(message.workspaceKey || message.sessionId);

const requests = {
  session_init: async (message, answer) => {
    await workspaceOf(message);
    await answer('session_init_ack');
  },

  session_destroy: async (message, answer) => {
    const { sessionId } = message;
    await cleanupSession(sessionId).catch(() => undefined);
    // A workspace with a key of its own is shared with other sessions.
    if (workspaces.requireKey(message.workspaceKey || sessionId) === sessionId) {
      await workspaces.removeWorkspace(sessionId);
    }
    await answer('session_destroy_ack');
  },

  exec: async (message, answer) => {
    const command = String(message.command || '').trim();
    if (!command) throw new Error('command is required');
    const { code, timedOut } = await runCommand(message.requestId, command, {
      prepare: async () => {
        await workspaces.requireFreeSpace();
        return workspaceOf(message);
      },
      env: message.env,
      timeoutMs: message.timeoutMs > 0 ? message.timeoutMs : null,
      onStdout: (data) => answer('stdout', { data }),
      onStderr: (data) => answer('stderr', { data }),
    });
    await answer('exit', { code, timedOut });
  },

  exec_cancel: async (message) => {
    endCommand(message.requestId);
  },

  file_read: async (message, answer) => {
    const { fullPath } = workspaces.locate(await workspaceOf(message), message.path);
    const maxBytes = Number.isInteger(message.maxBytes) ? message.maxBytes : undefined;
    const content = await workspaces.readFile(fullPath, maxBytes);
    await answer('file_read_result', { contentBase64: content.toString('base64') });
  },

  file_write: async (message, answer) => {
    const { fullPath } = workspaces.locate(await workspaceOf(message), message.path);
    const encoding = message.contentEncoding === 'base64' ? 'base64' : 'utf8';
    await workspaces.writeFile(fullPath, Buffer.from(String(message.content || ''), encoding));
    await answer('file_write_ack');
  },

  file_stat: async (message, answer) => {
    const { fullPath } = workspaces.locate(await workspaceOf(message), message.path);
    await answer('file_stat_result', await workspaces.statFile(fullPath));
  },

  artifact_request: async (message, answer) => {
    const folder = await workspaceOf(message);
    const files = new Map();
    for (const requestedPath of Array.isArray(message.paths) ? message.paths : []) {
      for (const file of await workspaces.listFiles(folder, requestedPath)) files.set(file.relativePath, file);
    }
    for (const { relativePath, fullPath } of files.values()) {
      try {
        const content = await workspaces.readFile(fullPath);
        await answer('artifact', {
          path: relativePath,
          content: content.toString('base64'),
          contentEncoding: 'base64',
        });
      } catch (error) {
        // One file that is too large, or gone meanwhile, does not hold back the others.
        log('warn', 'A file could not be handed over', { path: relativePath, error: error.message });
      }
    }
    await answer('artifact_done');
  },

  browser_action: async (message, answer) => {
    const action = String(message.action || '').trim();
    if (!action) throw new Error('action is required');
    const payload = message.payload && typeof message.payload === 'object' ? message.payload : {};
    const data = await performBrowserAction(message.sessionId, action, payload, {
      workspaceDir: await workspaceOf(message),
      scopePolicy: message.scopeBoundary,
    });
    await answer('browser_action_result', { data });
  },
};

const parse = (raw) => {
  try {
    return JSON.parse(raw.toString('utf-8'));
  } catch {
    return null;
  }
};

const handleMessage = async (socket, raw) => {
  const message = parse(raw);
  if (!message || !Object.hasOwn(requests, message.type)) return;

  const { type, requestId, sessionId } = message;
  const answer = (answerType, fields) => send(socket, { type: answerType, requestId, sessionId, ...fields });
  try {
    if (!requestId || !sessionId) throw new Error(`${type} requires requestId and sessionId`);
    await requests[type](message, answer);
  } catch (error) {
    log('warn', 'A request failed', { type, sessionId, error: error.message });
    await answer('error', { message: error.message || String(error) });
  }
};

// ---------------------------------------------------------------------------------------------------
// The connection
// ---------------------------------------------------------------------------------------------------

const prefixLengthOf = (netmask) => {
  const bits = netmask.split('.').map((part) => Number(part).toString(2).padStart(8, '0')).join('');
  return /^1*0*$/.test(bits) && bits.length === 32 ? bits.replaceAll('0', '').length : null;
};

/** The networks this runner stands in, for its page in Null AI. */
const networkAddresses = () =>
  Object.entries(os.networkInterfaces())
    .flatMap(([name, addresses]) => (addresses || []).map((entry) => ({ name, ...entry })))
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map((entry) => {
      const prefixLength = prefixLengthOf(entry.netmask);
      return `${entry.name}:${entry.address}${prefixLength === null ? '' : `/${prefixLength}`}`;
    })
    .slice(0, 16)
    .join(',');

let connection = null;
let retry = null;
let retryDelay = RECONNECT_INITIAL_DELAY_MS;
let stopping = false;

const connect = () => {
  const socket = new WebSocket(address, {
    handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'x-runner-version': version,
      'x-runner-protocol-version': String(PROTOCOL_VERSION),
      'x-runner-capabilities': CAPABILITIES.join(','),
      'x-runner-platform': process.platform,
      'x-runner-network-addresses': networkAddresses(),
    },
  });
  connection = socket;
  let heardAt = Date.now();
  let heartbeat = null;
  /** Set when the reason for the end of the connection was logged already. */
  let explained = false;

  let wire = null;
  socket.on('upgrade', (response) => {
    wire = response.socket;
  });

  socket.on('open', () => {
    retryDelay = RECONNECT_INITIAL_DELAY_MS;
    log('info', 'Connected', { address });
    // Any byte is a sign of life, also those of a large message that is still on its way. (Not before
    // the connection is open: whoever listens first takes what came together with the handshake.)
    wire.on('data', () => {
      heardAt = Date.now();
    });
    heartbeat = setInterval(() => {
      // A connection that broke without a goodbye looks open for a long time.
      if (Date.now() - heardAt > SILENT_FOR_MS) socket.terminate();
      else socket.ping();
    }, HEARTBEAT_INTERVAL_MS);
  });

  socket.on('message', (raw) => void handleMessage(socket, raw));

  socket.on('unexpected-response', (_request, response) => {
    explained = true;
    let reason = '';
    response.setEncoding('utf8').on('data', (chunk) => {
      reason = (reason + chunk).slice(0, 500);
    });
    response.once('close', () => {
      const status = response.statusCode;
      log('error', status === 401 ? TOKEN_NOT_VALID : 'The server refused the connection', { status, reason });
      if (status === 401 || status === 426) retryDelay = RECONNECT_MAX_DELAY_MS;
      socket.terminate();
    });
  });

  socket.on('error', (error) => {
    if (explained || stopping) return;
    explained = true;
    log('warn', 'The connection failed', { address, error: error.message || error.code || String(error) });
  });

  socket.on('close', (code) => {
    clearInterval(heartbeat);
    // Nobody takes their results any more, and the server asks again when it needs them.
    endAllCommands();
    if (stopping) return;

    if (code === CLOSED_REPLACED) {
      // Signing in again would throw the other one out, which would sign in again, and so on.
      log('error', 'Another runner signed in with the token of this one. This one stays away until it is started again. Every runner needs a token of its own.');
      void shutdownBrowserSessions().catch(() => undefined);
      return;
    }
    if (code === CLOSED_REVOKED) {
      log('error', TOKEN_NOT_VALID);
      retryDelay = RECONNECT_MAX_DELAY_MS;
    } else if (!explained) {
      log('warn', 'The connection ended', { code });
    }
    retry = setTimeout(connect, retryDelay + Math.floor(Math.random() * 500));
    retryDelay = Math.min(RECONNECT_MAX_DELAY_MS, retryDelay * 2);
  });
};

const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  clearTimeout(retry);
  endAllCommands();
  const closed = new Promise((resolve) => connection.once('close', resolve));
  connection.close(1000, 'shutdown');
  await shutdownBrowserSessions().catch(() => undefined);
  await Promise.race([closed, sleep(1_000)]);
  process.exit(0);
};

const start = async () => {
  await fs.mkdir(workspaces.ROOT, { recursive: true });
  setInterval(() => {
    void workspaces.removeUnusedWorkspaces().catch((error) => {
      log('warn', 'Old workspaces could not be removed', { error: error.message });
    });
  }, Math.max(60_000, Math.floor(workspaces.TTL_MS / 4)));
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  connect();
};

start().catch((error) => {
  log('error', 'The runner could not start', { error: error.message });
  process.exit(1);
});
