// The real disk behind the interface that the core expects.
import { lstat, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { app, shell } from 'electron';
import * as win32 from './win32.js';

const BIN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket';
const POLICY = 'Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer';
const MB = 1024 * 1024;

const slim = (s) => ({ dev: String(s.dev), ino: String(s.ino), size: Number(s.size), mtimeMs: Number(s.mtimeMs) });
const isGone = (error) => error.code === 'ENOENT' || error.code === 'ENOTDIR';

async function stat(file) {
  try {
    return slim(await lstat(file, { bigint: true }));
  } catch (error) {
    return isGone(error) ? null : { error: error.code };
  }
}

/** undefined: not a shortcut. null: a shortcut that cannot be read. Otherwise its target. */
function shortcutTarget(file) {
  if (path.extname(file).toLowerCase() !== '.lnk') return undefined;
  try {
    return path.win32.normalize(shell.readShortcutLink(file).target) || null;
  } catch {
    return null;
  }
}

async function inspect(file) {
  try {
    const link = await lstat(file, { bigint: true });
    const realPath = await realpath(file);
    const real = link.isSymbolicLink() ? link : await lstat(realPath, { bigint: true });
    const attributes = win32.attributes(realPath);
    if (!attributes) return { error: 'attributes' };
    return {
      realPath,
      ...slim(real),
      isFile: real.isFile(),
      isFolder: real.isDirectory(),
      isLink: link.isSymbolicLink(),
      system: attributes.system,
      cloudOnly: attributes.cloudOnly,
      volume: win32.volumeOf(realPath),
      shortcutTarget: shortcutTarget(realPath),
      inUse: real.isFile() && !attributes.cloudOnly && win32.isInUse(realPath),
    };
  } catch (error) {
    return { error: error.code ?? 'failed' };
  }
}

async function findById(item) {
  const found = win32.pathById(item.path, item.ino);
  if (!found) return null;
  const now = await stat(found);
  return now && now.dev === item.dev && now.ino === item.ino ? found : null;
}

async function list(folder) {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    return null;
  }
  const files = await Promise.all(entries.filter((e) => e.isFile()).map(async (entry) => {
    const info = await stat(path.join(folder, entry.name));
    return info && !info.error ? { name: entry.name, ...info } : null;
  }));
  return files.filter(Boolean);
}

// Measuring a large Recycle Bin is slow, so the result is kept for a while and our own moves are added.
const usage = new Map();
const USAGE_LIFETIME = 10 * 60_000;

async function binUsed(root) {
  const cached = usage.get(root);
  if (cached && performance.now() - cached.at < USAGE_LIFETIME) return cached.bytes;
  const bytes = await win32.binUsage(root);
  if (bytes === null) usage.delete(root);
  else usage.set(root, { bytes, at: performance.now() });
  return bytes;
}

async function trash(file) {
  const size = Number((await lstat(file)).size);
  const { root } = win32.volumeOf(file);
  // Electron asks Windows to recycle and aborts if the file would be destroyed instead.
  await shell.trashItem(file);
  const cached = usage.get(root);
  if (cached) cached.bytes += size;
}

/** Settings of the Recycle Bin for the disk that holds the file. Anything unclear is "not known". */
async function bin(file) {
  const volume = win32.volumeOf(file);
  const guid = /\{[0-9a-f-]+\}/i.exec(volume.name ?? '')?.[0];
  if (!guid) return { known: false };
  for (const root of [win32.HKCU, win32.HKLM]) {
    if (win32.readValue(root, POLICY, 'NoRecycleFiles')) return { known: true, enabled: false, capacity: 0, used: 0 };
  }
  // Windows writes the settings of a disk down only once its Recycle Bin was used or asked about, so ask first.
  const used = await binUsed(volume.root);
  if (used === null) return { known: false };
  const key = `${BIN}\\Volume\\${guid}`;
  const capacity = win32.readValue(win32.HKCU, key, 'MaxCapacity');
  const nuke = win32.readValue(win32.HKCU, key, 'NukeOnDelete');
  if (typeof capacity !== 'number' || win32.readValue(win32.HKCU, POLICY, 'RecycleBinSize') !== null) return { known: false };
  return { known: true, enabled: nuke !== 1, capacity: capacity * MB, used };
}

export const disk = {
  stat, inspect, findById, list, bin, trash,
};

export function placesFrom(env = process.env) {
  return {
    windows: env.SystemRoot,
    programFiles: [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432],
    programData: env.ProgramData,
    appData: [path.dirname(app.getPath('appData')), app.getPath('appData'), env.LOCALAPPDATA],
    app: [app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), env.PORTABLE_EXECUTABLE_FILE],
  };
}
