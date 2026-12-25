// A file is recognised by its NTFS file ID plus volume, never by its path alone.
import path from 'node:path';

const win = path.win32;

export function identityOf(stat) {
  return { dev: String(stat.dev), ino: String(stat.ino) };
}

export function sameIdentity(a, b) {
  return String(a.dev) === String(b.dev) && String(a.ino) === String(b.ino);
}

export function sameContent(item, stat) {
  return item.size === stat.size && item.mtimeMs === stat.mtimeMs;
}

export function samePath(a, b) {
  return win.normalize(a).toLowerCase() === win.normalize(b).toLowerCase();
}

export function isInside(child, parent) {
  const c = win.normalize(child).toLowerCase().replace(/\\+$/, '');
  const p = win.normalize(parent).toLowerCase().replace(/\\+$/, '');
  return c === p || c.startsWith(`${p}\\`);
}

export function inRecycleBin(filePath) {
  return /^[a-z]:\\\$recycle\.bin(\\|$)/i.test(win.normalize(filePath));
}

/**
 * Finds out what happened to a tracked file.
 * state: 'here' | 'renamed' | 'moved' | 'replaced' | 'missing' | 'unreadable'
 */
export async function locate(item, disk) {
  const stat = await disk.stat(item.path);
  if (stat?.error) return { state: 'unreadable' };
  if (stat && sameIdentity(item, stat)) return { state: 'here', path: item.path, stat };

  const found = await disk.findById(item);
  if (found && !inRecycleBin(found)) {
    const foundStat = await disk.stat(found);
    if (foundStat && !foundStat.error && sameIdentity(item, foundStat)) {
      const sameFolder = samePath(win.dirname(found), win.dirname(item.path));
      return { state: sameFolder ? 'renamed' : 'moved', path: found, stat: foundStat };
    }
  }
  return { state: stat ? 'replaced' : 'missing' };
}
