'use strict';
// null-ai: starts Null AI on this computer with Docker, then opens it signed in.
//
// It runs the repository's own docker-compose.yml (bundled into the package when it is published)
// with compose/release.yml on top: the backend and the app are pulled at this package's version,
// the sandbox image is built here from the repository at the same tag. Everything it writes lives
// in ~/.null-ai/app (or NULL_AI_CLI_HOME): the compose files of this version and a .env you own.

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const pkg = require('../package.json');

const PROJECT = 'null-ai';
const REPO = 'https://github.com/Null-Square/null-agent.git';
const MIN_ENGINE = '28.1.0'; // the sandbox network's interface_name and gw_priority
const MIN_COMPOSE = '2.36.0'; // interface_name in docker-compose.yml
const DEFAULT_PORT = 8080;

const ENV_TEMPLATE = `# Null AI settings for \`npx null-ai\`. Edit them, then run \`npx null-ai\` again.

# The port the app answers on. It listens on 127.0.0.1 only.
NULL_AI_PORT=${DEFAULT_PORT}

# Optional: a model key here connects that model on start. You can also connect one in the app.
# ANTHROPIC_API_KEY=
# OPENAI_API_KEY=
# DEEPSEEK_API_KEY=
# QWEN_API_KEY=
# MOONSHOT_API_KEY=

# Optional: private networks you may test from this computer, comma-separated. Every other private
# address stays closed to the sandbox.
# NULL_AI_PRIVATE_NETWORKS=10.20.0.0/24,192.168.50.7
`;

// ---------- pure helpers (tested) ----------

/** "v28.1.2", "28.1.2-rc1" or "2.29" → [28, 1, 2]. */
function parseVersion(text) {
  const m = String(text || '').trim().match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)] : null;
}

function atLeast(version, minimum) {
  const a = parseVersion(version);
  const b = parseVersion(minimum);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

/** The sign-in link from `npm run link` output. */
function extractLink(text) {
  const m = String(text || '').match(/https?:\/\/[^\s#]+#key=[A-Za-z0-9_-]+/);
  return m ? m[0] : null;
}

/** The command that opens a URL in the default browser. */
function openCommand(platform, url) {
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '', url] };
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  return { cmd: 'xdg-open', args: [url] };
}

/** Sets KEY=value in .env text, replacing an existing (possibly commented) line or appending one. */
function setEnvValue(text, key, value) {
  const line = `${key}=${value}`;
  const re = new RegExp(`^#?\\s*${key}=.*$`, 'm');
  if (re.test(text)) return text.replace(re, line);
  return `${text.replace(/\n*$/, '\n')}${line}\n`;
}

function readEnvValue(text, key) {
  const m = String(text || '').match(new RegExp(`^${key}=(.*)$`, 'm'));
  return m ? m[1].trim() : null;
}

function parseArgs(argv) {
  const out = { command: 'start', lab: true, open: true, port: null, help: false, version: false };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith('-')) out.command = rest.shift();
  while (rest.length) {
    const a = rest.shift();
    if (a === '--no-lab') out.lab = false;
    else if (a === '--no-open') out.open = false;
    else if (a === '--port') out.port = Number(rest.shift());
    else if (a.startsWith('--port=')) out.port = Number(a.slice(7));
    else if (a === '-h' || a === '--help') out.help = true;
    else if (a === '-v' || a === '--version') out.version = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (out.port !== null && (!Number.isInteger(out.port) || out.port < 1 || out.port > 65535)) {
    throw new Error('--port needs a number between 1 and 65535');
  }
  return out;
}

// ---------- where things are ----------

function appDir(env = process.env) {
  return env.NULL_AI_CLI_HOME || path.join(os.homedir(), '.null-ai', 'app');
}

/** The compose file this package starts: bundled when published, the repository's in a clone. */
function baseCompose() {
  const bundled = path.join(__dirname, '..', 'compose', 'docker-compose.yml');
  if (fs.existsSync(bundled)) return { file: bundled, source: `${REPO}#v${pkg.version}` };
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const inRepo = path.join(repoRoot, 'docker-compose.yml');
  if (fs.existsSync(inRepo)) return { file: inRepo, source: repoRoot };
  throw new Error('docker-compose.yml is missing from this package');
}

function prepareAppDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const base = baseCompose();
  fs.copyFileSync(base.file, path.join(dir, 'docker-compose.yml'));
  fs.copyFileSync(path.join(__dirname, '..', 'compose', 'release.yml'), path.join(dir, 'release.yml'));
  const envFile = path.join(dir, '.env');
  if (!fs.existsSync(envFile)) fs.writeFileSync(envFile, ENV_TEMPLATE, { mode: 0o600 });
  return { envFile, source: base.source };
}

// ---------- Docker ----------

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', shell: false, ...opts });
}

function checkDocker() {
  const client = run('docker', ['--version']);
  if (client.error || client.status !== 0) {
    return 'Null AI runs on Docker. Install Docker Desktop, or Docker Engine 28.1 or later, from https://docs.docker.com/get-docker/ and run npx null-ai again.';
  }
  const server = run('docker', ['version', '--format', '{{.Server.Version}}']);
  if (server.status !== 0 || !parseVersion(server.stdout)) {
    return 'Docker is installed but not running. Start Docker Desktop (or the Docker service), then run npx null-ai again.';
  }
  if (!atLeast(server.stdout, MIN_ENGINE)) {
    return `Null AI needs Docker Engine ${MIN_ENGINE} or later; this computer has ${server.stdout.trim()}. Update Docker and run npx null-ai again.`;
  }
  const compose = run('docker', ['compose', 'version', '--short']);
  if (compose.status !== 0 || !atLeast(compose.stdout, MIN_COMPOSE)) {
    return `Null AI needs Docker Compose ${MIN_COMPOSE} or later. Update Docker and run npx null-ai again.`;
  }
  return null;
}

function composeArgs(dir, args, lab = true) {
  return ['compose', '-p', PROJECT, '--project-directory', dir, '-f', path.join(dir, 'docker-compose.yml'),
    '-f', path.join(dir, 'release.yml'), ...(lab ? ['--profile', 'lab'] : []), ...args];
}

function composeEnv(source) {
  return { ...process.env, NULL_AI_VERSION: pkg.version, NULL_AI_SOURCE: source };
}

function compose(dir, source, args, { lab = true, capture = false } = {}) {
  const opts = { env: composeEnv(source), stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit' };
  return run('docker', composeArgs(dir, args, lab), opts);
}

function waitForApp(port, timeoutMs = 5 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const attempt = () => {
      const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 3000 }, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) return resolve(true);
        retry();
      });
      req.on('error', retry);
      req.on('timeout', () => { req.destroy(); });
    };
    const retry = () => (Date.now() > deadline ? resolve(false) : setTimeout(attempt, 2000));
    attempt();
  });
}

function signInLink(dir, source) {
  const res = compose(dir, source, ['exec', '-T', 'backend', 'npm', 'run', '--silent', 'link'], { capture: true });
  return res.status === 0 ? extractLink(res.stdout) : null;
}

function openBrowser(url) {
  const { cmd, args } = openCommand(process.platform, url);
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // the link is printed as well
  }
}

// ---------- commands ----------

const HELP = `null-ai ${pkg.version}: Null AI, the AI pentester that runs on your own computer.

Usage: npx null-ai [command] [options]

Commands:
  start     start Null AI and open it in your browser, signed in (the default)
  link      print your sign-in link again, and open it
  stop      stop Null AI; your data stays
  logs      follow the logs
  status    show what is running

Options:
  --no-lab      start without OWASP Juice Shop, the practice target
  --no-open     do not open the browser
  --port <n>    the port the app answers on (default ${DEFAULT_PORT}); saved for next time
  -v, --version
  -h, --help

Settings and model keys: ${path.join(appDir(), '.env')}
Update: npx null-ai@latest
`;

async function start(opts) {
  const problem = checkDocker();
  if (problem) { console.error(problem); return 1; }
  const dir = appDir();
  const { envFile, source } = prepareAppDir(dir);
  let envText = fs.readFileSync(envFile, 'utf8');
  if (opts.port) { envText = setEnvValue(envText, 'NULL_AI_PORT', opts.port); fs.writeFileSync(envFile, envText); }
  const port = Number(readEnvValue(envText, 'NULL_AI_PORT') || DEFAULT_PORT);

  const sandboxBuilt = run('docker', ['image', 'inspect', `null-ai-sandbox:${pkg.version}`]).status === 0;
  console.log(`Starting Null AI ${pkg.version}.`);
  if (!sandboxBuilt) console.log('The first start builds the sandbox image with its 55 tools on this computer. It takes a while; later starts take seconds.');
  const up = compose(dir, source, ['up', '-d'], { lab: opts.lab });
  if (up.status !== 0) { console.error('Docker could not start Null AI. Run npx null-ai logs to see why.'); return up.status || 1; }

  console.log(`Waiting for the app on http://localhost:${port} …`);
  if (!(await waitForApp(port))) { console.error('The app did not answer in time. Run npx null-ai logs to see why.'); return 1; }
  const link = signInLink(dir, source);
  if (!link) { console.error('Null AI is running, but the sign-in link could not be read. Run npx null-ai link.'); return 1; }
  console.log(`\nNull AI is running at http://localhost:${port}`);
  console.log(`Your sign-in link (it signs this browser in as you, so keep it to yourself):\n  ${link}`);
  if (opts.lab) console.log('Practice target: juice-shop.lab (OWASP Juice Shop, inside the sandbox network).');
  console.log('Stop it with: npx null-ai stop');
  if (opts.open) openBrowser(link);
  return 0;
}

function link(opts) {
  const dir = appDir();
  const { source } = prepareAppDir(dir);
  const url = signInLink(dir, source);
  if (!url) { console.error('Null AI is not running. Start it with: npx null-ai'); return 1; }
  console.log(url);
  if (opts.open) openBrowser(url);
  return 0;
}

function passthrough(args) {
  const problem = checkDocker();
  if (problem) { console.error(problem); return 1; }
  const dir = appDir();
  const { source } = prepareAppDir(dir);
  return compose(dir, source, args).status || 0;
}

async function main(argv) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(`${e.message}\n\n${HELP}`); return 2; }
  if (opts.help || opts.command === 'help') { console.log(HELP); return 0; }
  if (opts.version) { console.log(pkg.version); return 0; }
  switch (opts.command) {
    case 'start': return start(opts);
    case 'link': return link(opts);
    case 'stop': return passthrough(['stop']);
    case 'logs': return passthrough(['logs', '-f', '--tail', '200']);
    case 'status': return passthrough(['ps']);
    default: console.error(`Unknown command: ${opts.command}\n\n${HELP}`); return 2;
  }
}

module.exports = { main, parseVersion, atLeast, extractLink, openCommand, setEnvValue, readEnvValue, parseArgs, composeArgs, appDir, ENV_TEMPLATE };
