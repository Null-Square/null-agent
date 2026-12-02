#!/usr/bin/env node
// Copies the repository's docker-compose.yml into the package before `npm pack` / `npm publish`
// (prepack), so the CLI starts exactly the stack the repository defines, and removes the copy
// afterwards (postpack, `--clean`), so a clone always runs the repository's own file.
const fs = require('fs');
const path = require('path');

const source = path.resolve(__dirname, '..', '..', '..', 'docker-compose.yml');
const target = path.resolve(__dirname, '..', 'compose', 'docker-compose.yml');

if (process.argv.includes('--clean')) {
  fs.rmSync(target, { force: true });
  process.exit(0);
}
if (!fs.existsSync(source)) {
  console.error(`bundle-compose: ${source} not found`);
  process.exit(1);
}
fs.copyFileSync(source, target);
console.log(`bundle-compose: ${path.relative(process.cwd(), target)}`);
