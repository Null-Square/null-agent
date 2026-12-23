import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promises as fsp, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as workspaceFs from '@/shared/fs/workspaceFs';

const ESCAPE = 'policy.path_outside_workspace';

let root: string;
let workspace: string;
let host: string;
const at = (...names: string[]): string => path.join(workspace, ...names);
const outside = (...names: string[]): string => path.join(host, ...names);

beforeEach(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workspace-fs-'));
  workspace = path.join(root, 'ns-run-1');
  host = path.join(root, 'host');
  await fsp.mkdir(workspace);
  await fsp.mkdir(path.join(host, 'keys'), { recursive: true });
  await fsp.writeFile(outside('keys', 'id'), 'a key of this computer');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('a link that leads out of the workspace', () => {
  beforeEach(async () => {
    await fsp.symlink(outside('keys', 'id'), at('report.md'));
    await fsp.symlink(outside('keys'), at('notes'));
    await fsp.symlink('../host/keys/id', at('relative.md'));
    await fsp.symlink(outside('new.txt'), at('dangling.md'));
  });

  it.each(['report.md', 'relative.md', 'notes/id', 'dangling.md'])('is not read: %s', async (name) => {
    await expect(workspaceFs.readFile(at(name), 'utf8')).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.stat(at(name))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.exists(at(name))).resolves.toBe(false);
    await expect(workspaceFs.open(at(name))).rejects.toThrow(ESCAPE);
    expect(() => workspaceFs.createReadStream(at(name))).toThrow(ESCAPE);
  });

  it('is not written, emptied, appended to or copied over', async () => {
    for (const name of ['report.md', 'relative.md', 'notes/id']) {
      await expect(workspaceFs.writeFile(at(name), 'x')).rejects.toThrow(ESCAPE);
      await expect(workspaceFs.appendFile(at(name), 'x')).rejects.toThrow(ESCAPE);
      await expect(workspaceFs.copyFile(at('own.md'), at(name))).rejects.toThrow();
      await expect(workspaceFs.chmod(at(name), 0o777)).rejects.toThrow(ESCAPE);
    }
    expect(readFileSync(outside('keys', 'id'), 'utf8')).toBe('a key of this computer');
  });

  it('creates nothing on the other side', async () => {
    await expect(workspaceFs.writeFile(at('dangling.md'), 'x')).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.writeFile(at('notes', 'authorized_keys'), 'x')).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.mkdir(at('notes', 'new', 'deep'), { recursive: true })).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.mkdir(at('notes', 'new'))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.rename(at('own.md'), at('notes', 'own.md'))).rejects.toThrow();
    expect(existsSync(outside('new.txt'))).toBe(false);
    expect(await fsp.readdir(outside('keys'))).toEqual(['id']);
  });

  it('is not listed, copied out or removed from', async () => {
    await expect(workspaceFs.readdir(at('notes'))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.copyFile(at('report.md'), outside('stolen'))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.cp(at('notes'), outside('stolen'))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.rm(at('notes', 'id'))).rejects.toThrow(ESCAPE);
    expect(existsSync(outside('stolen'))).toBe(false);
    expect(existsSync(outside('keys', 'id'))).toBe(true);
  });

  it('is removed itself, not what it points to', async () => {
    await workspaceFs.rm(at('notes'), { recursive: true, force: true });
    await workspaceFs.unlink(at('report.md'));
    expect(await fsp.readdir(workspace)).toEqual(['dangling.md', 'relative.md']);
    expect(readFileSync(outside('keys', 'id'), 'utf8')).toBe('a key of this computer');
  });

  it('can be looked at as a link', async () => {
    expect((await workspaceFs.lstat(at('report.md'))).isSymbolicLink()).toBe(true);
  });
});

describe('paths written to look harmless', () => {
  it('does not take the folder of another run for this one', async () => {
    await fsp.mkdir(path.join(root, 'ns-run-10'));
    await fsp.writeFile(path.join(root, 'ns-run-10', 'secret.md'), 'of another run');
    await fsp.symlink('../ns-run-10/secret.md', at('mine.md'));
    await expect(workspaceFs.readFile(at('mine.md'))).rejects.toThrow(ESCAPE);
  });

  it('checks a workspace inside another path that contains links', async () => {
    const alias = path.join(root, 'alias');
    await fsp.symlink(root, alias);
    await fsp.writeFile(at('own.md'), 'mine');
    await fsp.symlink(outside('keys', 'id'), at('report.md'));
    await expect(workspaceFs.readFile(path.join(alias, 'ns-run-1', 'own.md'), 'utf8')).resolves.toBe('mine');
    await expect(workspaceFs.readFile(path.join(alias, 'ns-run-1', 'report.md'))).rejects.toThrow(ESCAPE);
  });
});

describe('what is not a plain file', () => {
  it('refuses a pipe at once instead of waiting for its other end', async () => {
    execFileSync('mkfifo', [at('report.md')]);
    await expect(workspaceFs.readFile(at('report.md'))).rejects.toMatchObject({ code: 'EINVAL' });
    await expect(workspaceFs.writeFile(at('report.md'), 'x')).rejects.toMatchObject({ code: 'EINVAL' });
    expect(() => workspaceFs.createReadStream(at('report.md'))).toThrow('not a plain file');
  });

  it('refuses a folder', async () => {
    await fsp.mkdir(at('evidence'));
    await expect(workspaceFs.readFile(at('evidence'))).rejects.toMatchObject({ code: 'EISDIR' });
    await expect(workspaceFs.readFile(workspace)).rejects.toMatchObject({ code: 'EISDIR' });
  });
});

describe('the normal work of a run', () => {
  it('writes, appends, reads and lists like fs does', async () => {
    await workspaceFs.mkdir(at('evidence', 'http'), { recursive: true, mode: 0o777 });
    await workspaceFs.writeFile(at('evidence', 'http', 'one.txt'), 'a longer first version');
    await workspaceFs.writeFile(at('evidence', 'http', 'one.txt'), 'short', 'utf8');
    await workspaceFs.appendFile(at('evidence', 'http', 'one.txt'), ' + more');
    expect(await workspaceFs.readFile(at('evidence', 'http', 'one.txt'), 'utf8')).toBe('short + more');
    expect((await workspaceFs.stat(at('evidence', 'http', 'one.txt'))).size).toBe(12);
    expect(await workspaceFs.readdir(at('evidence'))).toEqual(['http']);

    const [entry] = await workspaceFs.readdir(at('evidence', 'http'), { withFileTypes: true });
    expect([entry.name, entry.isFile(), entry.parentPath]).toEqual(['one.txt', true, at('evidence', 'http')]);

    const chunks: string[] = [];
    for await (const chunk of workspaceFs.createReadStream(at('evidence', 'http', 'one.txt'), { encoding: 'utf8' })) {
      chunks.push(chunk as string);
    }
    expect(chunks.join('')).toBe('short + more');
  });

  it('follows links that stay inside', async () => {
    await workspaceFs.mkdir(at('reports', 'final'), { recursive: true });
    await workspaceFs.writeFile(at('reports', 'final', 'report.md'), 'done');
    await fsp.symlink('final', at('reports', 'latest'));
    await workspaceFs.writeFile(at('reports', 'latest', 'summary.md'), 'short');
    expect(await workspaceFs.readFile(at('reports', 'latest', 'report.md'), 'utf8')).toBe('done');
    expect(await workspaceFs.readdir(at('reports', 'latest'))).toEqual(['report.md', 'summary.md']);
  });

  it('says what is missing by the name that was asked for', async () => {
    const missing = at('evidence', 'none.txt');
    await expect(workspaceFs.readFile(missing)).rejects.toMatchObject({ code: 'ENOENT' });
    await workspaceFs.mkdir(at('evidence'));
    await expect(workspaceFs.readFile(missing)).rejects.toMatchObject({ code: 'ENOENT', path: missing });
    await expect(workspaceFs.readFile(missing)).rejects.toThrow(missing);
    await expect(workspaceFs.readFile(path.join(root, 'ns-run-2', 'x'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(workspaceFs.rm(missing, { force: true })).resolves.toBeUndefined();
    await expect(workspaceFs.rm(missing)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('creates a file only once when asked to', async () => {
    await workspaceFs.writeFile(at('lock'), 'first', { flag: 'wx', mode: 0o600 });
    await expect(workspaceFs.writeFile(at('lock'), 'second', { flag: 'wx' })).rejects.toMatchObject({ code: 'EEXIST' });
    expect((await workspaceFs.stat(at('lock'))).mode & 0o777).toBe(0o600);
    await workspaceFs.chmod(at('lock'), 0o640);
    expect((await workspaceFs.stat(at('lock'))).mode & 0o777).toBe(0o640);
  });

  it('copies files and folders there and back, with links as links and modes as they were', async () => {
    const copy = path.join(root, 'copy');
    await workspaceFs.mkdir(at('a', 'b'), { recursive: true });
    await workspaceFs.writeFile(at('a', 'one.bin'), Buffer.alloc(3 * 1024 * 1024, 7));
    await workspaceFs.writeFile(at('a', 'b', 'run.sh'), '#!/bin/sh', { mode: 0o755 });
    await fsp.symlink(outside('keys', 'id'), at('a', 'link'));
    await fsp.symlink(outside('keys'), at('a', 'keys'));
    execFileSync('mkfifo', [at('a', 'pipe')]);

    await workspaceFs.cp(at('a'), copy);
    await workspaceFs.rm(at('a'), { recursive: true });
    await workspaceFs.cp(copy, at('a'));
    // A second copy goes over the first, links included.
    await workspaceFs.cp(copy, at('a'));

    const found = String(execFileSync('find', [at('a'), '-mindepth', '1', '-printf', '%y %P\n']));
    expect(found.trim().split('\n').sort()).toEqual(['d b', 'f b/run.sh', 'f one.bin', 'l keys', 'l link']);
    expect((await fsp.stat(at('a', 'one.bin'))).size).toBe(3 * 1024 * 1024);
    expect((await fsp.stat(at('a', 'b', 'run.sh'))).mode & 0o777).toBe(0o755);
    expect(await fsp.readlink(at('a', 'link'))).toBe(outside('keys', 'id'));
    await expect(workspaceFs.readFile(at('a', 'link'))).rejects.toThrow(ESCAPE);
    expect(await fsp.readdir(outside('keys'))).toEqual(['id']);
  });

  it('removes a tree with everything in it, however deep', async () => {
    await fsp.mkdir(at('deep', ...Array.from({ length: 300 }, () => 'd')), { recursive: true });
    await workspaceFs.writeFile(at('deep', 'd', 'file'), 'x');
    await fsp.symlink(outside('keys'), at('deep', 'd', 'link'));
    await workspaceFs.rm(at('deep'), { recursive: true });
    expect(await fsp.readdir(workspace)).toEqual([]);
    await workspaceFs.rm(workspace, { recursive: true, force: true });
    expect(existsSync(workspace)).toBe(false);
    expect(await fsp.readdir(outside('keys'))).toEqual(['id']);
  });

  it('puts a workspace in the place of another', async () => {
    const stage = `${workspace}.restore-1`;
    await workspaceFs.mkdir(stage, { recursive: true });
    await workspaceFs.writeFile(path.join(stage, 'state.json'), '{}');
    await workspaceFs.rename(workspace, `${workspace}.previous-1`);
    await workspaceFs.rename(stage, workspace);
    expect(await workspaceFs.readdir(workspace)).toEqual(['state.json']);
  });

  it('leaves paths outside of workspaces to fs', async () => {
    await fsp.symlink(outside('keys', 'id'), path.join(root, 'link'));
    expect(await workspaceFs.readFile(path.join(root, 'link'), 'utf8')).toBe('a key of this computer');
    await workspaceFs.writeFile(outside('plain.txt'), 'x');
    expect(await workspaceFs.readdir(host)).toEqual(['keys', 'plain.txt']);
  });
});

describe('a folder that is swapped for a link while it is used', () => {
  /** What a process in the sandbox can do: change the folder all the time, from outside this process. */
  const SWAP = `
    const fs = require('node:fs');
    const [folder, aside, elsewhere] = process.argv.slice(1);
    process.stdout.write('ready');
    for (;;) {
      fs.renameSync(folder, aside);
      fs.symlinkSync(elsewhere, folder);
      fs.unlinkSync(folder);
      fs.renameSync(aside, folder);
    }`;

  it('never reads or writes on the other side', async () => {
    await fsp.mkdir(at('evidence'));
    await fsp.writeFile(at('evidence', 'id'), 'of the run');
    const sandbox = spawn(process.execPath, ['-e', SWAP, at('evidence'), at('aside'), outside('keys')]);
    await once(sandbox.stdout, 'data');

    const seen = new Set<string>();
    try {
      const until = Date.now() + 1_500;
      while (Date.now() < until) {
        seen.add(await workspaceFs.readFile(at('evidence', 'id'), 'utf8').catch(() => 'refused'));
        await workspaceFs.writeFile(at('evidence', 'planted'), 'x').catch(() => undefined);
        await workspaceFs.rm(at('evidence', 'planted'), { force: true }).catch(() => undefined);
      }
    } finally {
      sandbox.kill('SIGKILL');
      await once(sandbox, 'close');
    }

    expect([...seen].sort()).toEqual(['of the run', 'refused']);
    expect(await fsp.readdir(outside('keys'))).toEqual(['id']);
  });
});

describe('names that somebody else chose', () => {
  it('stay in their folder', () => {
    expect(workspaceFs.pathInside(workspace, 'evidence/one.txt')).toBe(at('evidence', 'one.txt'));
    expect(workspaceFs.pathInside(workspace, './a/../b')).toBe(at('b'));
    expect(workspaceFs.pathInside(workspace, at('own.md'))).toBe(at('own.md'));
    for (const name of ['../host/keys/id', '../ns-run-10/x', 'a/../../host', '/etc/passwd', `${workspace}0/x`]) {
      expect(() => workspaceFs.pathInside(workspace, name)).toThrow(ESCAPE);
    }
  });
});

describe('a list of the files in a folder', () => {
  it('has the plain files and nothing that a link leads to', async () => {
    await workspaceFs.mkdir(at('evidence', 'raw'), { recursive: true });
    await workspaceFs.writeFile(at('evidence', 'raw', 'one.txt'), '12345');
    await workspaceFs.writeFile(at('evidence', 'left-out.txt'), '1');
    await fsp.symlink(outside('keys'), at('evidence', 'keys'));
    await fsp.symlink(outside('keys', 'id'), at('evidence', 'id'));
    execFileSync('mkfifo', [at('evidence', 'pipe')]);
    const files = await workspaceFs.listFiles(at('evidence'), { skip: (name) => name === 'left-out.txt' });
    expect(files).toEqual([
      { absolutePath: at('evidence', 'raw', 'one.txt'), relativePath: 'raw/one.txt', size: 5 },
    ]);
  });

  it('fails for a folder that is not there, unless the caller deals with it', async () => {
    await expect(workspaceFs.listFiles(at('none'))).rejects.toMatchObject({ code: 'ENOENT' });
    const unreadable = vi.fn();
    await expect(workspaceFs.listFiles(at('none'), { unreadable })).resolves.toEqual([]);
    expect(unreadable).toHaveBeenCalledWith(expect.objectContaining({ code: 'ENOENT' }), at('none'));
  });
});

describe('where a path really is', () => {
  it('is told for links that stay inside only', async () => {
    await workspaceFs.mkdir(at('reports', 'final'), { recursive: true });
    await fsp.symlink('final', at('reports', 'latest'));
    await fsp.symlink(outside('keys'), at('reports', 'keys'));
    expect(await workspaceFs.realpath(at('reports', 'latest'))).toBe(path.join(await fsp.realpath(workspace), 'reports', 'final'));
    await expect(workspaceFs.realpath(at('reports', 'keys'))).rejects.toThrow(ESCAPE);
    await expect(workspaceFs.realpath(at('reports', 'none'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('the names of workspace folders', () => {
  it('names a folder after its owner and back', () => {
    expect(workspaceFs.workspaceFolderName('run', '42')).toBe('ns-run-42');
    expect(workspaceFs.workspaceFolderOwner('ns-agent-a b')).toEqual({ kind: 'agent', id: 'a b' });
    expect(workspaceFs.workspaceFolderOwner('ns-run-')).toBeNull();
    expect(workspaceFs.workspaceFolderOwner('null-ai')).toBeNull();
  });
});
