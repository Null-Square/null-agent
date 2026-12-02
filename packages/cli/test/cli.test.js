'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const cli = require('../lib/cli');
const pkg = require('../package.json');

test('versions compare by number, with or without a leading v', () => {
  assert.deepEqual(cli.parseVersion('v28.1.2'), [28, 1, 2]);
  assert.deepEqual(cli.parseVersion('2.29'), [2, 29, 0]);
  assert.equal(cli.atLeast('29.0.0', '28.1.0'), true);
  assert.equal(cli.atLeast('28.1.0', '28.1.0'), true);
  assert.equal(cli.atLeast('28.0.9', '28.1.0'), false);
  assert.equal(cli.atLeast('v2.24.1', '2.24.0'), true);
  assert.equal(cli.atLeast('2.23.3', '2.24.0'), false);
  assert.equal(cli.atLeast('', '2.24.0'), false);
});

test('the sign-in link is read from the backend output', () => {
  const out = 'Open this link once in your browser:\n  http://localhost:8080/#key=AbC-_123\n(key file: /var/lib/null-ai/secrets/owner-key)\n';
  assert.equal(cli.extractLink(out), 'http://localhost:8080/#key=AbC-_123');
  assert.equal(cli.extractLink('nothing here'), null);
});

test('the browser opens with the platform command', () => {
  assert.deepEqual(cli.openCommand('win32', 'http://x/#key=1'), { cmd: 'cmd', args: ['/c', 'start', '', 'http://x/#key=1'] });
  assert.deepEqual(cli.openCommand('darwin', 'u'), { cmd: 'open', args: ['u'] });
  assert.deepEqual(cli.openCommand('linux', 'u'), { cmd: 'xdg-open', args: ['u'] });
});

test('.env values are set in place, commented or not, and read back', () => {
  let text = cli.ENV_TEMPLATE;
  assert.equal(cli.readEnvValue(text, 'NULL_AI_PORT'), '8080');
  text = cli.setEnvValue(text, 'NULL_AI_PORT', 9090);
  assert.equal(cli.readEnvValue(text, 'NULL_AI_PORT'), '9090');
  text = cli.setEnvValue(text, 'ANTHROPIC_API_KEY', 'k');
  assert.equal(cli.readEnvValue(text, 'ANTHROPIC_API_KEY'), 'k');
  assert.equal(text.match(/ANTHROPIC_API_KEY/g).length, 1);
  assert.equal(cli.readEnvValue(cli.setEnvValue('A=1', 'B', '2'), 'B'), '2');
});

test('arguments: a command, then options', () => {
  assert.deepEqual(cli.parseArgs([]), { command: 'start', lab: true, open: true, port: null, help: false, version: false });
  assert.equal(cli.parseArgs(['link', '--no-open']).open, false);
  assert.equal(cli.parseArgs(['--no-lab']).lab, false);
  assert.equal(cli.parseArgs(['start', '--port', '9000']).port, 9000);
  assert.equal(cli.parseArgs(['--port=9001']).port, 9001);
  assert.throws(() => cli.parseArgs(['--port', 'x']), /--port/);
  assert.throws(() => cli.parseArgs(['--nope']), /Unknown option/);
});

test('compose runs the repository file with the release layer, as project null-ai', () => {
  const args = cli.composeArgs('/home/me/.null-ai/app', ['up', '-d']);
  assert.deepEqual(args.slice(0, 5), ['compose', '-p', 'null-ai', '--project-directory', '/home/me/.null-ai/app']);
  assert.ok(args.includes(path.join('/home/me/.null-ai/app', 'docker-compose.yml')));
  assert.ok(args.includes(path.join('/home/me/.null-ai/app', 'release.yml')));
  assert.deepEqual(args.slice(-4), ['--profile', 'lab', 'up', '-d']);
  assert.ok(!cli.composeArgs('/d', ['up'], false).includes('--profile'));
});

test('the release layer pulls this version and builds the sandbox from the same tag', () => {
  const release = fs.readFileSync(path.join(__dirname, '..', 'compose', 'release.yml'), 'utf8');
  assert.match(release, /ghcr\.io\/null-square\/null-ai-server:\$\{NULL_AI_VERSION/);
  assert.doesNotMatch(release, /null-ai-backend/); // the private platform's package
  assert.match(release, /ghcr\.io\/null-square\/null-ai-app:\$\{NULL_AI_VERSION/);
  assert.match(release, /null-ai-sandbox:\$\{NULL_AI_VERSION/);
  assert.match(release, /SANDBOX_IMAGE: null-ai-sandbox:\$\{NULL_AI_VERSION/);
  assert.match(release, /context: \$\{NULL_AI_SOURCE/);
  // the root package and the CLI release together
  const root = require('../../../package.json');
  assert.equal(pkg.version, root.version);
});

test('NULL_AI_CLI_HOME moves the app folder', () => {
  assert.equal(cli.appDir({ NULL_AI_CLI_HOME: '/tmp/x' }), '/tmp/x');
  assert.match(cli.appDir({}), /\.null-ai[\\/]app$/);
});
