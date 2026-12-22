/**
 * The file functions for everything that reads or writes a run's workspace.
 *
 * A workspace is a folder on this computer that is also mounted into the run's sandbox, where
 * anything may run. A link left there (`report.md -> ~/.ssh/id_ed25519`, `notes -> /etc`) is resolved
 * by plain `fs` on this side of the mount: reading it hands the agent a file of this computer, and
 * writing to it overwrites one.
 *
 * These functions take the paths and arguments of `fs/promises` and behave the same, except that a
 * path inside a workspace never leads out of it. Links that stay inside work, everything else is
 * refused, and so is anything that is not a plain file or folder (reading a pipe would wait forever).
 * A path that is not in a workspace goes to `fs` as it is. ESLint keeps the domains on this module.
 *
 * Checking a path and using it are two steps, and the sandbox can swap a folder for a link in
 * between. On Linux every folder on the way is therefore opened without following links and the last
 * step is taken from the opened folder, so there is no path left to swap. Elsewhere the opened file is
 * compared with the one the checked path names.
 */
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  createReadStream as createFileReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  promises as fsp,
  realpathSync,
  type Dirent,
  type ReadStream,
  type Stats,
} from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type WorkspaceKind = 'run' | 'agent';

/** `ns-run-<run id>`, `ns-agent-<session id>`: the one place that names the shared folders. */
export const workspaceFolderName = (kind: WorkspaceKind, ownerId: string): string => `ns-${kind}-${ownerId}`;

/** The owner a workspace folder is named after, or null for any other folder. */
export const workspaceFolderOwner = (name: string): { kind: WorkspaceKind; id: string } | null => {
  const match = /^ns-(run|agent)-(.*\S.*)$/u.exec(name);
  return match ? { kind: match[1] as WorkspaceKind, id: match[2].trim() } : null;
};

/** The workspace a path lies in, or null. */
const workspaceOf = (target: string): string | null => {
  const segments = path.resolve(target).split(path.sep);
  const index = segments.findIndex((segment) => workspaceFolderOwner(segment) !== null);
  return index === -1 ? null : segments.slice(0, index + 1).join(path.sep);
};

const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const DIRECTORY = constants.O_DIRECTORY ?? 0;
const NO_WAIT = constants.O_NONBLOCK ?? 0;
/** Lets the last step be taken from an opened folder: `/proc/self/fd/<folder>/<name>`. Linux only. */
const OPENED = existsSync('/proc/self/fd') ? '/proc/self/fd' : null;

const failure = (code: string, message: string, target: string): NodeJS.ErrnoException =>
  Object.assign(new Error(message), { code, path: target });

const leavesWorkspace = (target: string): NodeJS.ErrnoException =>
  failure('EWORKSPACE', 'policy.path_outside_workspace', target);

const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | null)?.code;

/**
 * The path of a name in a folder, for names that somebody else chose (a tool call, a manifest, a
 * stored reference). Refuses one that leads out of the folder: `../x`, or an absolute path elsewhere.
 */
export const pathInside = (folder: string, name: string): string => {
  const root = path.resolve(folder);
  const target = path.resolve(root, name);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) throw leavesWorkspace(name);
  return target;
};

/** The names from the workspace down to where a path really is, with the links on the way resolved. */
const segmentsInside = (workspace: string, target: string, followLast: boolean): string[] => {
  const absolute = path.resolve(target);
  if (absolute === workspace) return [];
  const root = realpathSync.native(workspace);
  let existing = followLast ? absolute : path.dirname(absolute);
  const missing = followLast ? [] : [path.basename(absolute)];
  for (;;) {
    try {
      const inside = path.relative(root, realpathSync.native(existing));
      if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) throw leavesWorkspace(target);
      return [...inside.split(path.sep).filter(Boolean), ...missing];
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
      missing.unshift(path.basename(existing));
      existing = path.dirname(existing);
    }
  }
};

/** A folder that was reached without following a link, to take the last step from. */
interface ReachedFolder {
  /** The path of one of its entries that cannot be made to mean another place. */
  entry(name: string): string;
  /** The folder itself. */
  self: string;
  close(): void;
}

const openFolder = (at: string, target: string): number => {
  try {
    return openSync(at, constants.O_RDONLY | DIRECTORY | NO_FOLLOW);
  } catch (error) {
    // A link in the way: it was put there after the path was resolved, or it leads nowhere.
    if ((errorCode(error) === 'ENOTDIR' || errorCode(error) === 'ELOOP') && lstatSync(at).isSymbolicLink()) {
      throw leavesWorkspace(target);
    }
    throw error;
  }
};

const makeFolder = (at: string, mode?: number): void => {
  try {
    mkdirSync(at, { mode });
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
  }
};

const reachFolder = (
  workspace: string,
  folders: string[],
  target: string,
  create?: { mode?: number },
): ReachedFolder => {
  if (!OPENED) {
    let at = realpathSync.native(workspace);
    for (const name of folders) {
      at = path.join(at, name);
      if (create) makeFolder(at, create.mode);
      if (lstatSync(at).isSymbolicLink()) throw leavesWorkspace(target);
    }
    return { entry: (name) => path.join(at, name), self: at, close: () => undefined };
  }

  let folder = openSync(workspace, constants.O_RDONLY | DIRECTORY);
  try {
    for (const name of folders) {
      const at = `${OPENED}/${folder}/${name}`;
      let next: number;
      try {
        next = openFolder(at, target);
      } catch (error) {
        if (!create || errorCode(error) !== 'ENOENT') throw error;
        makeFolder(at, create.mode);
        next = openFolder(at, target);
      }
      closeSync(folder);
      folder = next;
    }
  } catch (error) {
    closeSync(folder);
    throw error;
  }
  const reached = folder;
  return {
    entry: (name) => `${OPENED}/${reached}/${name}`,
    self: `${OPENED}/${reached}`,
    close: () => closeSync(reached),
  };
};

/** The name a person or a log knows, instead of the number of an opened folder. */
const nameAsAsked = (error: unknown, used: string, target: string): unknown => {
  if (error instanceof Error && error.message.includes(used)) {
    error.message = error.message.split(used).join(target);
    if ('path' in error) (error as NodeJS.ErrnoException).path = target;
  }
  return error;
};

/** Takes the last step to a path inside a workspace. `null` stands for the workspace folder itself. */
const withEntry = async <T>(
  workspace: string,
  target: string,
  options: { followLast?: boolean },
  use: (entry: string | null) => Promise<T>,
): Promise<T> => {
  const segments = segmentsInside(workspace, target, options.followLast ?? true);
  const name = segments.pop();
  if (name === undefined) return use(null);
  const folder = reachFolder(workspace, segments, target);
  const entry = folder.entry(name);
  try {
    return await use(entry);
  } catch (error) {
    if (errorCode(error) === 'ELOOP') throw leavesWorkspace(target);
    throw nameAsAsked(error, entry, target);
  } finally {
    folder.close();
  }
};

const FLAGS: Record<string, number> = {
  r: constants.O_RDONLY,
  'r+': constants.O_RDWR,
  w: constants.O_WRONLY | constants.O_CREAT,
  wx: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
  a: constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND,
};

/** Only plain files are opened: a pipe never answers, and a device file is a door to this computer. */
const assertPlainFile = (stats: Stats | undefined, target: string): void => {
  if (!stats || stats.isFile()) return;
  if (stats.isSymbolicLink()) throw leavesWorkspace(target);
  throw stats.isDirectory()
    ? failure('EISDIR', `EISDIR: this is a folder, '${target}'`, target)
    : failure('EINVAL', `EINVAL: not a plain file, '${target}'`, target);
};

/** Without `/proc`: the opened file has to be the one that the checked path names. */
const isStillThere = (workspace: string, target: string, opened: Stats): boolean => {
  const found = lstatSync(path.join(realpathSync.native(workspace), ...segmentsInside(workspace, target, true)));
  return found.dev === opened.dev && found.ino === opened.ino;
};

const openEntry = async (
  workspace: string,
  target: string,
  entry: string,
  flags: keyof typeof FLAGS,
  mode?: number,
): Promise<FileHandle> => {
  assertPlainFile(lstatSync(entry, { throwIfNoEntry: false }), target);
  const handle = await fsp.open(entry, FLAGS[flags] | NO_FOLLOW | NO_WAIT, mode);
  try {
    const stats = await handle.stat();
    assertPlainFile(stats, target);
    if (!OPENED && !isStillThere(workspace, target, stats)) throw leavesWorkspace(target);
    // Emptied here and not by the open flag, which would act before anything was checked.
    if (flags === 'w') await handle.truncate(0);
    return handle;
  } catch (error) {
    await handle.close();
    throw error;
  }
};

export type FileFlag = 'r' | 'r+' | 'w' | 'wx' | 'a';

/** An opened plain file. The caller closes it. */
export const open = async (target: string, flags: FileFlag = 'r', mode?: number): Promise<FileHandle> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.open(target, flags, mode);
  return withEntry(workspace, target, {}, (entry) =>
    entry
      ? openEntry(workspace, target, entry, flags, mode)
      : Promise.reject(failure('EISDIR', `EISDIR: this is a folder, '${target}'`, target)));
};

const withFile = async <T>(
  target: string,
  flags: FileFlag,
  mode: number | undefined,
  use: (file: FileHandle) => Promise<T>,
): Promise<T> => {
  const file = await open(target, flags, mode);
  try {
    return await use(file);
  } finally {
    await file.close();
  }
};

export async function readFile(target: string): Promise<Buffer>;
export async function readFile(target: string, encoding: BufferEncoding): Promise<string>;
export async function readFile(target: string, encoding?: BufferEncoding): Promise<Buffer | string> {
  return withFile(target, 'r', undefined, (file) => file.readFile(encoding));
}

type WriteOptions = BufferEncoding | { encoding?: BufferEncoding; flag?: 'w' | 'wx' | 'a'; mode?: number };

export const writeFile = async (
  target: string,
  data: string | Uint8Array,
  options: WriteOptions = {},
): Promise<void> => {
  const { encoding = 'utf8', flag = 'w', mode } = typeof options === 'string' ? { encoding: options } : options;
  await withFile(target, flag, mode, (file) => file.writeFile(data, encoding));
};

export const appendFile = (target: string, data: string | Uint8Array, encoding?: BufferEncoding): Promise<void> =>
  writeFile(target, data, { encoding, flag: 'a' });

export const createReadStream = (target: string, options: { encoding?: BufferEncoding } = {}): ReadStream => {
  const workspace = workspaceOf(target);
  if (!workspace) return createFileReadStream(target, options);
  const segments = segmentsInside(workspace, target, true);
  const name = segments.pop() ?? '.';
  const folder = reachFolder(workspace, segments, target);
  try {
    const entry = folder.entry(name);
    assertPlainFile(lstatSync(entry), target);
    const fd = openSync(entry, constants.O_RDONLY | NO_FOLLOW | NO_WAIT);
    return createFileReadStream(target, { ...options, fd });
  } finally {
    folder.close();
  }
};

export const lstat = async (target: string): Promise<Stats> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.lstat(target);
  return withEntry(workspace, target, { followLast: false }, (entry) => fsp.lstat(entry ?? target));
};

export const stat = async (target: string): Promise<Stats> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.stat(target);
  return withEntry(workspace, target, {}, async (entry) => {
    if (!entry) return fsp.stat(target);
    const stats = await fsp.lstat(entry);
    if (stats.isSymbolicLink()) throw leavesWorkspace(target);
    return stats;
  });
};

/** Where a path really is, with the links on the way resolved. */
export const realpath = async (target: string): Promise<string> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.realpath(target);
  await stat(target);
  return path.join(realpathSync.native(workspace), ...segmentsInside(workspace, target, true));
};

export const access = async (target: string): Promise<void> => {
  await stat(target);
};

/** Whether something is there that may be read: a link out of the workspace is not. */
export const exists = (target: string): Promise<boolean> => access(target).then(() => true, () => false);

export const chmod = async (target: string, mode: number): Promise<void> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.chmod(target, mode);
  return withEntry(workspace, target, {}, async (entry) => {
    if (!entry) return fsp.chmod(target, mode);
    const handle = await fsp.open(entry, constants.O_RDONLY | NO_FOLLOW | NO_WAIT);
    try {
      await handle.chmod(mode);
    } finally {
      await handle.close();
    }
  });
};

export const mkdir = async (target: string, options: { recursive?: boolean; mode?: number } = {}): Promise<void> => {
  const workspace = workspaceOf(target);
  if (!workspace || path.resolve(target) === workspace) {
    await fsp.mkdir(target, options);
    return;
  }
  if (!options.recursive) {
    await withEntry(workspace, target, { followLast: false }, (entry) => fsp.mkdir(entry ?? target, options));
    return;
  }
  await fsp.mkdir(workspace, { recursive: true });
  reachFolder(workspace, segmentsInside(workspace, target, true), target, { mode: options.mode }).close();
};

const withFolder = async <T>(workspace: string, target: string, use: (folder: ReachedFolder) => Promise<T>): Promise<T> => {
  const folder = reachFolder(workspace, segmentsInside(workspace, target, true), target);
  try {
    return await use(folder);
  } catch (error) {
    throw nameAsAsked(error, folder.self, target);
  } finally {
    folder.close();
  }
};

export async function readdir(target: string): Promise<string[]>;
export async function readdir(target: string, options: { withFileTypes: true }): Promise<Dirent[]>;
export async function readdir(target: string, options?: { withFileTypes: true }): Promise<string[] | Dirent[]> {
  const workspace = workspaceOf(target);
  const list = async (folder: string): Promise<Dirent[]> => fsp.readdir(folder, { withFileTypes: true });
  const entries = workspace ? await withFolder(workspace, target, ({ self }) => list(self)) : await list(target);
  if (!options?.withFileTypes) return entries.map((entry) => entry.name);
  if (workspace) for (const entry of entries) entry.parentPath = path.resolve(target);
  return entries;
}

export const rename = async (from: string, to: string): Promise<void> => {
  const [source, destination] = [workspaceOf(from), workspaceOf(to)];
  const use = (workspace: string | null, target: string, then: (at: string) => Promise<void>): Promise<void> =>
    workspace ? withEntry(workspace, target, { followLast: false }, (entry) => then(entry ?? target)) : then(target);
  await use(source, from, (at) => use(destination, to, (place) => fsp.rename(at, place)));
};

/** More rounds than any folder tree made for a reason needs. */
const MOST_ROUNDS = 10_000;

/** What a running sandbox did in the meantime: the next round looks at the folder again. */
const changedMeanwhile = (error: unknown): void => {
  if (!['ENOENT', 'ENOTDIR', 'ELOOP', 'ENOTEMPTY'].includes(errorCode(error) ?? '')) throw error;
};

/**
 * Empties a folder that a running sandbox may still be changing. The folders in it are opened without
 * following links and their own folders moved up one level, so nothing is reached through a path that
 * could be swapped, and a tree of any depth never holds more than two folders open.
 */
const emptyFolder = async (folder: string): Promise<void> => {
  for (let round = 0; round < MOST_ROUNDS; round += 1) {
    const entries = await fsp.readdir(folder, { withFileTypes: true });
    if (entries.length === 0) return;
    for (const entry of entries) {
      const at = `${folder}/${entry.name}`;
      if (!entry.isDirectory()) {
        await fsp.unlink(at).catch(changedMeanwhile);
        continue;
      }
      let fd: number;
      try {
        fd = openSync(at, constants.O_RDONLY | DIRECTORY | NO_FOLLOW);
      } catch (error) {
        changedMeanwhile(error);
        continue;
      }
      try {
        for (const inner of await fsp.readdir(`${OPENED}/${fd}`, { withFileTypes: true })) {
          const innerAt = `${OPENED}/${fd}/${inner.name}`;
          await (inner.isDirectory()
            ? fsp.rename(innerAt, `${folder}/.removed-${randomUUID()}`)
            : fsp.unlink(innerAt)
          ).catch(changedMeanwhile);
        }
      } finally {
        closeSync(fd);
      }
      await fsp.rmdir(at).catch(changedMeanwhile);
    }
  }
  throw failure('ENOTEMPTY', 'ENOTEMPTY: files keep appearing in this folder', folder);
};

export const rm = async (target: string, options: { recursive?: boolean; force?: boolean } = {}): Promise<void> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.rm(target, options);
  try {
    await withEntry(workspace, target, { followLast: false }, async (entry) => {
      const at = entry ?? target;
      if (!OPENED || !options.recursive || !(await fsp.lstat(at)).isDirectory()) return fsp.rm(at, options);
      const fd = openSync(at, constants.O_RDONLY | DIRECTORY | NO_FOLLOW);
      try {
        await emptyFolder(`${OPENED}/${fd}`);
      } finally {
        closeSync(fd);
      }
      return fsp.rmdir(at);
    });
  } catch (error) {
    if (!(options.force && errorCode(error) === 'ENOENT')) throw error;
  }
};

export const unlink = (target: string): Promise<void> => rm(target);

/** A new folder outside of every workspace that only this process can open. The caller removes it. */
export const privateFolder = (name: string): Promise<string> => fsp.mkdtemp(path.join(os.tmpdir(), `${name}-`));

export const rmdir = async (target: string): Promise<void> => {
  const workspace = workspaceOf(target);
  if (!workspace) return fsp.rmdir(target);
  return withEntry(workspace, target, { followLast: false }, (entry) => fsp.rmdir(entry ?? target));
};

export const copyFile = async (from: string, to: string): Promise<void> => {
  if (!workspaceOf(from) && !workspaceOf(to)) return fsp.copyFile(from, to);
  await withFile(from, 'r', undefined, async (source) => {
    const mode = (await source.stat()).mode & 0o777;
    await withFile(to, 'w', mode, async (destination) => {
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      for (;;) {
        const { bytesRead } = await source.read(buffer, 0, buffer.length, null);
        if (bytesRead === 0) break;
        for (let written = 0; written < bytesRead; ) {
          written += (await destination.write(buffer, written, bytesRead - written)).bytesWritten;
        }
      }
      // As `fs.copyFile` does it: a file that belongs to somebody else keeps its mode.
      await destination.chmod(mode).catch((error: unknown) => {
        if (errorCode(error) !== 'EPERM') throw error;
      });
    });
  });
};

/** Copies a link as a link, to the same place it named. It is not followed. */
const copyLink = async (from: string, to: string): Promise<void> => {
  const [source, destination] = [workspaceOf(from), workspaceOf(to)];
  const leadsTo = source
    ? await withEntry(source, from, { followLast: false }, (entry) => fsp.readlink(entry ?? from))
    : await fsp.readlink(from);
  await rm(to, { recursive: true, force: true });
  if (!destination) return fsp.symlink(leadsTo, to);
  await withEntry(destination, to, { followLast: false }, (entry) => fsp.symlink(leadsTo, entry ?? to));
};

/** Copies a file, or a folder with everything in it. Links stay links, special files are left out. */
export const cp = async (from: string, to: string): Promise<void> => {
  if (!(await stat(from)).isDirectory()) {
    await copyFile(from, to);
    return;
  }
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const [source, copy] = [path.join(from, entry.name), path.join(to, entry.name)];
    if (entry.isDirectory()) await cp(source, copy);
    else if (entry.isFile()) await copyFile(source, copy);
    else if (entry.isSymbolicLink()) await copyLink(source, copy);
  }
};

export interface FoundFile {
  absolutePath: string;
  /** Below the folder that was listed, with forward slashes. */
  relativePath: string;
  size: number;
}

interface ListOptions {
  /** Leaves a file, or a folder with everything in it, out. */
  skip?: (relativePath: string) => boolean;
  /** Called for a folder that cannot be read, which is then left out. Without it, the list fails. */
  unreadable?: (error: unknown, folder: string) => void;
}

/** Every plain file below a folder. Links, special files and what vanishes meanwhile are left out. */
export const listFiles = async (folder: string, { skip, unreadable }: ListOptions = {}): Promise<FoundFile[]> => {
  const files: FoundFile[] = [];
  const list = async (at: string, below: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(at, { withFileTypes: true });
    } catch (error) {
      if (below && errorCode(error) === 'ENOENT') return;
      if (!unreadable) throw error;
      unreadable(error, at);
      return;
    }
    for (const entry of entries) {
      const relativePath = below ? `${below}/${entry.name}` : entry.name;
      if (skip?.(relativePath)) continue;
      const absolutePath = path.join(at, entry.name);
      if (entry.isDirectory()) {
        await list(absolutePath, relativePath);
      } else if (entry.isFile()) {
        const stats = await lstat(absolutePath).catch(() => null);
        if (stats?.isFile()) files.push({ absolutePath, relativePath, size: stats.size });
      }
    }
  };
  await list(folder, '');
  return files;
};

/** The bytes that the files below a folder hold, leaving out what cannot be read. */
export const folderSize = async (folder: string): Promise<number> => {
  const files = await listFiles(folder, { unreadable: () => undefined });
  return files.reduce((total, file) => total + file.size, 0);
};
