const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = path.resolve(process.env.WORKSPACE_ROOT || '/workspace');
/** A workspace nobody used for this long is removed. */
const TTL_MS = Number(process.env.WORKSPACE_TTL_MS || 7 * 24 * 60 * 60 * 1000);
const MIN_FREE_MB = 500;
/** The server takes messages of up to 100 MiB, and a file grows by a third on its way. */
const MAX_FILE_BYTES = 64 * 1024 * 1024;

const requireKey = (value) => {
  const key = String(value || '').trim().replace(/^\/+/, '');
  if (!/^[A-Za-z0-9._:-]+$/.test(key) || key === '.' || key === '..') {
    throw new Error('Invalid workspace key');
  }
  return key;
};

/** The folder of a workspace. Sessions that share a key share the folder. */
const openWorkspace = async (key) => {
  const folder = path.join(ROOT, requireKey(key));
  await fs.mkdir(path.join(folder, '.artifacts'), { recursive: true });
  await fs.utimes(folder, new Date(), new Date());
  return folder;
};

const removeWorkspace = (key) => fs.rm(path.join(ROOT, requireKey(key)), { recursive: true, force: true });

const removeUnusedWorkspaces = async () => {
  const entries = await fs.readdir(ROOT, { withFileTypes: true });
  for (const entry of entries.filter((candidate) => candidate.isDirectory())) {
    const folder = path.join(ROOT, entry.name);
    const { mtimeMs } = await fs.stat(folder);
    if (mtimeMs < Date.now() - TTL_MS) await fs.rm(folder, { recursive: true, force: true });
  }
};

const requireFreeSpace = async () => {
  const { bavail, bsize } = await fs.statfs(ROOT);
  const freeMb = Math.floor((bavail * bsize) / 1024 / 1024);
  if (freeMb < MIN_FREE_MB) {
    throw new Error(`Insufficient disk space: ${freeMb}MB available, ${MIN_FREE_MB}MB required`);
  }
};

const locate = (folder, requestedPath) => {
  const relativePath = String(requestedPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!relativePath) throw new Error('path is required');
  const fullPath = path.resolve(folder, relativePath);
  if (fullPath !== folder && !fullPath.startsWith(`${folder}${path.sep}`)) {
    throw new Error('Path escapes workspace');
  }
  return { relativePath, fullPath };
};

/** Reads a file, or only its first `maxBytes`. */
const readFile = async (fullPath, maxBytes) => {
  // Without O_NONBLOCK, opening a named pipe would wait for somebody to write to it.
  const file = await fs.open(fullPath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error('Not a file');
    if (maxBytes === undefined && stat.size > MAX_FILE_BYTES) {
      throw new Error(
        `File is too large to transfer: ${Math.ceil(stat.size / 1024 / 1024)}MB, the limit is ${MAX_FILE_BYTES / 1024 / 1024}MB`,
      );
    }
    const content = Buffer.alloc(Math.min(stat.size, maxBytes ?? MAX_FILE_BYTES, MAX_FILE_BYTES));
    let filled = 0;
    while (filled < content.length) {
      const { bytesRead } = await file.read(content, filled, content.length - filled, filled);
      if (bytesRead === 0) break;
      filled += bytesRead;
    }
    return content.subarray(0, filled);
  } finally {
    await file.close();
  }
};

const writeFile = async (fullPath, content) => {
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content);
};

const statFile = async (fullPath) => {
  const stat = await fs.stat(fullPath).catch(() => null);
  return {
    exists: Boolean(stat),
    isFile: stat?.isFile() ?? false,
    sizeBytes: stat?.size ?? 0,
    mtimeMs: stat?.mtimeMs ?? null,
  };
};

/** The files at a path: the file itself, or everything below the folder. Links are left out. */
const listFiles = async (folder, requestedPath) => {
  const { relativePath, fullPath } = locate(folder, requestedPath);
  const stat = await fs.lstat(fullPath).catch(() => null);
  if (stat?.isFile()) return [{ relativePath, fullPath }];
  if (!stat?.isDirectory()) return [];
  const files = [];
  for (const name of await fs.readdir(fullPath)) {
    files.push(...(await listFiles(folder, `${relativePath}/${name}`)));
  }
  return files;
};

module.exports = {
  ROOT,
  TTL_MS,
  listFiles,
  locate,
  openWorkspace,
  readFile,
  removeUnusedWorkspaces,
  removeWorkspace,
  requireFreeSpace,
  requireKey,
  statFile,
  writeFile,
};
