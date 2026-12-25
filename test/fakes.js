// An in-memory disk and clock. Nothing here touches real files.
import path from 'node:path';
import { Engine } from '../src/core/engine.js';
import { blockedPlaces } from '../src/core/safety.js';
import { Store } from '../src/core/store.js';

const win = path.win32;
const LOCAL = { kind: 'local', fileSystem: 'NTFS' };

export class FakeClock {
  constructor(start = new Date(2026, 0, 5, 12, 0).getTime()) {
    this.wall = start;
    this.up = 3_600_000;
    this.boot = 'boot-1';
  }

  now() { return this.wall; }

  uptime() { return this.up; }

  bootId() { return this.boot; }

  pass(ms) { this.wall += ms; this.up += ms; }

  jump(ms) { this.wall += ms; }

  powerOff(ms) {
    this.wall += ms;
    this.up = 60_000;
    this.boot = `boot-${Number(this.boot.slice(5)) + 1}`;
  }
}

export class FakeDisk {
  constructor(clock) {
    this.clock = clock;
    this.files = new Map();
    this.nextIno = 100n;
    this.trashed = [];
    this.recycle = { known: true, enabled: true, capacity: 1e9, used: 0 };
  }

  put(filePath, extra = {}) {
    this.nextIno += 1n;
    const file = {
      dev: '1', ino: String(this.nextIno), size: 1000, mtimeMs: this.clock.now() - 600_000,
      isFile: true, isLink: false, system: false, cloudOnly: false, inUse: false, volume: LOCAL, ...extra,
    };
    this.files.set(filePath, file);
    return file;
  }

  move(from, to) {
    const file = this.files.get(from);
    this.files.delete(from);
    this.files.set(to, file);
  }

  edit(filePath) {
    const file = this.files.get(filePath);
    file.size += 1;
    file.mtimeMs = this.clock.now();
  }

  async stat(filePath) {
    const file = this.files.get(filePath);
    return file ? { ...file } : null;
  }

  async inspect(filePath) {
    const file = this.files.get(filePath);
    return file ? { realPath: filePath, ...file } : { error: 'ENOENT' };
  }

  async findById({ dev, ino }) {
    for (const [filePath, file] of this.files) if (file.dev === dev && file.ino === ino) return filePath;
    return null;
  }

  async list(folder) {
    if (!this.files.has(folder)) return null;
    return [...this.files].filter(([p, f]) => f.isFile && win.dirname(p) === folder)
      .map(([p, f]) => ({ name: win.basename(p), ...f }));
  }

  async bin() { return this.recycle; }

  async trash(filePath) {
    if (this.trashFails) throw new Error('refused');
    this.trashed.push({ path: filePath, at: this.clock.now(), ...this.files.get(filePath) });
    this.files.delete(filePath);
  }
}

export class FakeFs {
  files = new Map();

  async readFile(file) {
    if (!this.files.has(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return this.files.get(file);
  }

  async writeFile(file, text) {
    if (this.full) throw Object.assign(new Error('full'), { code: 'ENOSPC' });
    this.files.set(file, text);
  }

  async rename(from, to) {
    this.files.set(to, await this.readFile(from));
    this.files.delete(from);
  }

  async copyFile(from, to) { this.files.set(to, await this.readFile(from)); }

  async mkdir() { /* folders are implied */ }
}

export const PLACES = blockedPlaces({
  windows: 'C:\\Windows',
  programFiles: ['C:\\Program Files', 'C:\\Program Files (x86)'],
  programData: 'C:\\ProgramData',
  appData: ['C:\\Users\\sam\\AppData'],
  app: ['D:\\Tools\\BestBefore'],
});

export function setup({ clock = new FakeClock(), fs = new FakeFs(), disk } = {}) {
  const store = new Store(fs, 'C:\\data', () => clock.now());
  const files = disk ?? new FakeDisk(clock);
  let id = store.state.items.length;
  const engine = new Engine({
    store, disk: files, clock, places: PLACES, newId: () => `id-${clock.now()}-${id += 1}`,
  });
  return { engine, store, disk: files, clock, fs };
}

export const DOWNLOADS = 'C:\\Users\\sam\\Downloads';
export const at = (name) => `${DOWNLOADS}\\${name}`;

/** One check as the app does it: whatever is due for a reminder is shown and recorded. */
export async function tick(engine, { shown = true } = {}) {
  const result = await engine.check();
  if (shown && result.remind.length) await engine.markReminded(result.remind.map((i) => i.id));
  return result;
}
