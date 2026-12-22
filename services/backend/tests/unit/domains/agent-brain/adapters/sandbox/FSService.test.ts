import * as fsp from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FSService } from '@/domains/agent-brain/adapters/sandbox/FSService';
import type { SessionState } from '@/domains/agent-brain/domain/types';

const session = { id: 's1' } as SessionState;
const ESCAPE = 'policy.path_outside_workspace';

let root: string;
let workspaceDir: string;
let service: FSService;

beforeEach(async () => {
  root = await fsp.mkdtemp(path.join(os.tmpdir(), 'fs-service-'));
  workspaceDir = path.join(root, 'ns-run-1');
  await fsp.mkdir(workspaceDir);
  await fsp.writeFile(path.join(root, 'host-secret'), 'not for the sandbox');
  service = new FSService({
    resolveRoots: () => ({ workspaceDir, artifactsDir: path.join(workspaceDir, 'artifacts') }),
  });
});

afterEach(() => fsp.rm(root, { recursive: true, force: true }));

describe('FSService', () => {
  it('needs a workspace', async () => {
    const homeless = new FSService({ resolveRoots: () => ({ workspaceDir: '', artifactsDir: '' }) });
    await expect(homeless.writeFile(session, 'note.txt', 'data')).rejects.toThrow(
      'Session workspace directory is not configured.',
    );
  });

  it('writes, reads and describes files in the workspace', async () => {
    await service.writeFile(session, 'notes/report.txt', 'hello');
    expect(await fsp.readFile(path.join(workspaceDir, 'notes', 'report.txt'), 'utf8')).toBe('hello');
    expect(String(await service.readFile(session, 'notes/report.txt'))).toBe('hello');
    expect(await service.stat(session, 'notes/report.txt')).toMatchObject({
      size: 5,
      isDirectory: false,
      isSymbolicLink: false,
    });
  });

  it('reads only as much of a file as asked for, from either end', async () => {
    await service.writeFile(session, 'large.jsonl', 'abcdef');
    expect(String(await service.readFile(session, 'large.jsonl', 4))).toBe('abcd');
    expect(String(await service.readFile(session, 'large.jsonl', 0))).toBe('');
    expect(String(await service.readFile(session, 'large.jsonl', 100))).toBe('abcdef');
    expect(String(await service.readFileTail(session, 'large.jsonl', 2))).toBe('ef');
    expect(String(await service.readFileTail(session, 'large.jsonl', 0))).toBe('');
  });

  it('writes artifacts under names of its own', async () => {
    const written = await service.writeArtifact(session, {
      prefix: 'my report!',
      extension: '.txt',
      content: 'data',
    });
    expect(written.relativePath).toMatch(/^artifacts\/my-report--\d+-[0-9a-f-]{36}\.txt$/);
    expect(await fsp.readFile(written.absolutePath, 'utf8')).toBe('data');
  });

  it('refuses names that lead out of the workspace, also into one with a longer name', async () => {
    await fsp.mkdir(path.join(root, 'ns-run-10'));
    await fsp.writeFile(path.join(root, 'ns-run-10', 'other.txt'), 'of another run');
    for (const name of ['../host-secret', '../ns-run-10/other.txt', path.join(root, 'host-secret')]) {
      await expect(service.readFile(session, name)).rejects.toThrow(ESCAPE);
      await expect(service.writeFile(session, name, 'x')).rejects.toThrow(ESCAPE);
    }
    expect(await fsp.readFile(path.join(root, 'host-secret'), 'utf8')).toBe('not for the sandbox');
  });

  it('refuses links that lead out of the workspace', async () => {
    await fsp.symlink(path.join(root, 'host-secret'), path.join(workspaceDir, 'innocent.txt'));
    await fsp.symlink(root, path.join(workspaceDir, 'artifacts'));
    await expect(service.readFile(session, 'innocent.txt')).rejects.toThrow(ESCAPE);
    await expect(service.readFile(session, 'innocent.txt', 4)).rejects.toThrow(ESCAPE);
    await expect(service.readFileTail(session, 'innocent.txt', 4)).rejects.toThrow(ESCAPE);
    await expect(service.writeFile(session, 'innocent.txt', 'x')).rejects.toThrow(ESCAPE);
    await expect(service.writeArtifact(session, { prefix: 'a', content: 'x' })).rejects.toThrow(ESCAPE);
    expect(await service.stat(session, 'innocent.txt')).toMatchObject({ isSymbolicLink: true });
    expect((await fsp.readdir(root)).sort()).toEqual(['host-secret', 'ns-run-1']);
  });
});
