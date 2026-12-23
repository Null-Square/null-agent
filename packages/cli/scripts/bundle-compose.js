#!/usr/bin/env node
// Copies the repository's docker-compose.yml, LICENSE and NOTICE into the package before `npm pack` /
// `npm publish` (prepack), so the CLI starts exactly the stack the repository defines and carries its
// license, and removes the copies afterwards (postpack, `--clean`), so a clone always runs the
// repository's own file.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..', '..');
const cli = path.resolve(__dirname, '..');
const copies = [
  ['docker-compose.yml', path.join('compose', 'docker-compose.yml')],
  ['LICENSE', 'LICENSE'],
  ['NOTICE', 'NOTICE'],
];

for (const [from, to] of copies) {
  const target = path.join(cli, to);
  if (process.argv.includes('--clean')) fs.rmSync(target, { force: true });
  else fs.copyFileSync(path.join(root, from), target);
}
