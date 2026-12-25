// One JSON file, replaced atomically, with one backup.
// A damaged file is kept aside, never overwritten, and puts everything on hold until the user looks.
import path from 'node:path';

export const VERSION = 1;
const HISTORY_LIMIT = 500;

export function emptyState() {
  return {
    version: VERSION,
    items: [],
    rules: [],
    history: [],
    settings: {
      language: null, background: null, theme: 'system', shortcut: null, remindDays: 1, contextMenu: null,
    },
    meta: { holds: [], clock: null, lastCheckAt: 0 },
  };
}

const isText = (v) => typeof v === 'string' && v.length > 0;
const isTime = (v) => Number.isFinite(v) && v >= 0;

export function validItem(i) {
  return Boolean(i) && isText(i.id) && isText(i.path) && isText(i.name) && isText(i.dev) && isText(i.ino)
    && Number.isFinite(i.size) && Number.isFinite(i.mtimeMs) && isText(i.term)
    && isTime(i.startedAt) && isTime(i.expiresAt)
    && (i.reminder === null || isTime(i.reminder?.shownAt));
}

export function validRule(r) {
  return Boolean(r) && isText(r.id) && isText(r.path) && Number.isInteger(r.days) && r.days > 0
    && typeof r.enabled === 'boolean' && typeof r.known?.ids === 'object' && typeof r.known?.names === 'object'
    && r.known.ids !== null && r.known.names !== null;
}

/** Antivirus and backup programs can hold a file for a moment, so a refusal is tried again. */
async function patiently(work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt === 12) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 25 * attempt); });
    }
  }
}

function parse(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !Number.isInteger(data.version)) throw new Error('damaged');
  if (data.version > VERSION) return { newer: true };
  if (!Array.isArray(data.items) || !Array.isArray(data.rules) || !Array.isArray(data.history)) throw new Error('damaged');
  const base = emptyState();
  const whole = data.items.every(validItem) && data.rules.every(validRule) && Array.isArray(data.meta?.holds);
  return {
    whole,
    state: {
      ...base,
      items: data.items.filter(validItem),
      rules: data.rules.filter(validRule),
      history: data.history.filter((h) => h && isText(h.name) && isTime(h.at)),
      settings: { ...base.settings, ...data.settings },
      meta: { ...base.meta, ...data.meta, holds: Array.isArray(data.meta?.holds) ? data.meta.holds : [] },
    },
  };
}

export class Store {
  #writable = true;
  #last = Promise.resolve();

  /** `fs` needs readFile, writeFile, rename, mkdir and copyFile from node:fs/promises. */
  constructor(fs, folder, now = Date.now) {
    this.fs = fs;
    this.now = now;
    this.folder = folder;
    this.file = path.join(folder, 'data.json');
    this.backup = path.join(folder, 'data.backup.json');
    this.temp = path.join(folder, 'data.json.tmp');
    this.state = emptyState();
  }

  async #read(file) {
    let text;
    try {
      text = await patiently(() => this.fs.readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { absent: true };
      throw error; // not readable right now is not the same as damaged
    }
    try {
      return parse(text);
    } catch {
      return { damaged: true };
    }
  }

  /** status: 'ok' | 'new' | 'restored' | 'damaged' | 'newer' */
  async load() {
    const main = await this.#read(this.file);
    if (main.newer) return this.#lock();
    if (main.whole) {
      this.state = main.state;
      return 'ok';
    }
    const backup = await this.#read(this.backup);
    if (backup.newer) return this.#lock();
    if (main.absent && backup.absent) return 'new';

    if (!main.absent) await this.#keepAside(this.file);
    // A whole backup may be older than the last change, so its dates are not trusted without a look.
    const best = backup.whole ? backup : [main, backup].find((r) => r.state);
    if (!backup.whole && !backup.absent) await this.#keepAside(this.backup);
    if (!best) {
      this.#hold('damaged');
      return 'damaged';
    }
    this.state = best.state;
    for (const item of this.state.items) item.reminder = null;
    this.#hold('restored');
    return 'restored';
  }

  #lock() {
    this.#writable = false;
    this.#hold('newer');
    return 'newer';
  }

  #hold(reason) {
    if (!this.state.meta.holds.includes(reason)) this.state.meta.holds.push(reason);
  }

  async #keepAside(file) {
    const name = `${path.basename(file, '.json')}.damaged-${this.now()}.json`;
    try {
      await this.fs.copyFile(file, path.join(this.folder, name));
    } catch { /* the copy is only for manual rescue */ }
    this.skipBackup = true;
  }

  /** Saves wait for each other: a check and a changed setting may ask at the same moment and share one temporary file. */
  save() {
    const mine = this.#last.then(() => this.#write());
    this.#last = mine.catch(() => {}); // a failed save is reported to its caller and does not stop the next one
    return mine;
  }

  /** Resolves when every save asked for so far has ended. */
  idle() {
    return this.#last;
  }

  async #write() {
    if (!this.#writable) throw new Error('read-only');
    this.state.history = this.state.history.slice(0, HISTORY_LIMIT);
    await this.fs.mkdir(this.folder, { recursive: true });
    await this.fs.writeFile(this.temp, JSON.stringify(this.state), { encoding: 'utf8', flush: true });
    // The main file is only ever replaced in one step, so there is no moment without it.
    if (!this.skipBackup) {
      try {
        await patiently(() => this.fs.copyFile(this.file, `${this.backup}.tmp`));
        await patiently(() => this.fs.rename(`${this.backup}.tmp`, this.backup));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    await patiently(() => this.fs.rename(this.temp, this.file));
    this.skipBackup = false;
  }
}
