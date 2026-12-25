// Puts the pure rules together: look at every file, remind, and move to the Recycle Bin
// only what passed all of them. The disk, the clock and the storage are handed in.
import path from 'node:path';
import { DAY, extend, LIMITS, reminderAt, resolveTerm } from './expiry.js';
import { identityOf, locate, sameContent, sameIdentity, samePath } from './identity.js';
import * as rules from './rules.js';
import * as safety from './safety.js';

const win = path.win32;
const LOST = ['missing', 'replaced'];

export class Engine {
  #busy = Promise.resolve();
  #started = false;

  /**
   * disk:  stat, inspect, findById, list, bin, trash
   * clock: now(), uptime(), bootId()
   */
  constructor({ store, disk, clock, places, newId, limits = LIMITS }) {
    Object.assign(this, { store, disk, clock, places, newId, limits });
  }

  get state() { return this.store.state; }

  get items() { return this.state.items; }

  /** One operation at a time, so a click can never interleave with a check. */
  #exclusive(work) {
    const result = this.#busy.then(work);
    this.#busy = result.catch(() => {});
    return result;
  }

  /** Resolves once everything started so far is finished and saved. */
  idle() {
    return this.#busy;
  }

  #pick(ids) {
    return this.items.filter((item) => ids.includes(item.id));
  }

  #drop(items) {
    this.state.items = this.items.filter((item) => !items.includes(item));
  }

  // ---- adding -------------------------------------------------------------

  async #examine(filePath) {
    const name = win.basename(filePath);
    const info = await this.disk.inspect(filePath);
    const verdict = safety.checkPlace(info, this.places);
    return { path: filePath, name, info, ...verdict };
  }

  /** Says which files can get a date, without changing anything. */
  async examine(paths) {
    const results = [];
    for (const filePath of paths) {
      const { info, ...rest } = await this.#examine(filePath);
      results.push(rest);
    }
    return results;
  }

  add(paths, term, date) {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      const end = resolveTerm(term, now, date);
      const results = [];
      for (const filePath of paths) {
        const { info, ...result } = await this.#examine(filePath);
        if (result.ok) result.id = this.#track(info, end, now, null).id;
        results.push(result);
      }
      await this.store.save();
      return results;
    });
  }

  #track(info, end, now, ruleId) {
    const known = this.items.find((i) => sameIdentity(i, info));
    const item = {
      id: known?.id ?? this.newId(),
      path: info.realPath,
      name: win.basename(info.realPath),
      ...identityOf(info),
      size: info.size,
      mtimeMs: info.mtimeMs,
      term: end.term,
      startedAt: now,
      expiresAt: end.expiresAt,
      ruleId,
      reminder: null,
      ask: null,
      seen: null,
      hold: null,
      retryAt: 0,
      batchOk: false,
    };
    // An entry for a different file that used to live under this path is no longer needed.
    this.state.items = this.items.filter((i) => i !== known && !(LOST.includes(i.ask) && samePath(i.path, item.path)));
    this.items.push(item);
    return item;
  }

  // ---- answers from the user ----------------------------------------------

  extend(ids, days = 7) {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      for (const item of this.#pick(ids)) {
        if (LOST.includes(item.ask)) continue;
        this.#accept(item);
        Object.assign(item, extend(item, now, days), { reminder: null, hold: null, retryAt: 0, batchOk: false });
      }
      this.#releaseEmptyBatch(now);
      await this.store.save();
    });
  }

  setTerm(id, term, date) {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      const end = resolveTerm(term, now, date);
      for (const item of this.#pick([id])) {
        if (LOST.includes(item.ask)) continue;
        this.#accept(item);
        Object.assign(item, end, { startedAt: now, reminder: null, hold: null, retryAt: 0, batchOk: false });
      }
      this.#releaseEmptyBatch(now);
      await this.store.save();
    });
  }

  /** "Let it go": the user has seen the question, so the date stands. */
  letGo(ids) {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      for (const item of this.#pick(ids)) {
        if (LOST.includes(item.ask)) continue;
        this.#accept(item);
        if (!item.reminder && now >= this.#remindAt(item)) item.reminder = { shownAt: now };
      }
      await this.store.save();
    });
  }

  // Accepts what the user was shown, not what is on the disk now. An edit made after
  // the question was asked is therefore found by the next check and asked about again.
  #accept(item) {
    if (item.ask === 'changed' && item.seen) Object.assign(item, item.seen);
    item.ask = null;
    item.seen = null;
  }

  /** Takes the date off. The file itself is not touched. */
  remove(ids) {
    return this.#exclusive(async () => {
      this.#drop(this.#pick(ids));
      this.#releaseEmptyBatch(this.clock.now());
      await this.store.save();
    });
  }

  markReminded(ids) {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      for (const item of this.#pick(ids)) {
        if (!item.reminder && now >= this.#remindAt(item)) item.reminder = { shownAt: now };
      }
      await this.store.save();
    });
  }

  confirmHold(reason) {
    return this.#exclusive(async () => {
      if (reason === 'newer') return;
      const now = this.clock.now();
      if (reason === 'batch') {
        for (const item of this.#overdue(now)) {
          item.batchOk = true;
          item.reminder ??= { shownAt: now };
        }
      }
      this.state.meta.holds = this.state.meta.holds.filter((h) => h !== reason);
      await this.store.save();
    });
  }

  #overdue(now) {
    return this.items.filter((i) => i.expiresAt <= now && !LOST.includes(i.ask));
  }

  #releaseEmptyBatch(now) {
    if (this.#overdue(now).every((i) => i.batchOk)) {
      this.state.meta.holds = this.state.meta.holds.filter((h) => h !== 'batch');
    }
  }

  #hold(reason) {
    if (!this.state.meta.holds.includes(reason)) this.state.meta.holds.push(reason);
  }

  #remindAt(item) {
    return reminderAt(item, this.limits, this.state.settings.remindDays);
  }

  clearHistory() {
    return this.#exclusive(async () => {
      this.state.history = [];
      await this.store.save();
    });
  }

  // ---- folder rules -------------------------------------------------------

  addRule(folder, days) {
    return this.#exclusive(async () => {
      const info = await this.disk.inspect(folder);
      if (!info || info.error || !info.isFolder) return { ok: false, reason: 'not-a-folder' };
      const verdict = safety.checkPlace({ ...info, isFile: true }, this.places);
      if (!verdict.ok) return verdict;
      if (win.parse(info.realPath).root === info.realPath) return { ok: false, reason: 'blocked' };
      if (this.state.rules.some((r) => samePath(r.path, info.realPath))) return { ok: false, reason: 'rule-exists' };
      const entries = await this.disk.list(info.realPath);
      if (!entries) return { ok: false, reason: 'unreadable' };
      const rule = rules.createRule({ id: this.newId(), path: info.realPath, days, now: this.clock.now(), entries });
      this.state.rules.push(rule);
      await this.store.save();
      return { ok: true, id: rule.id };
    });
  }

  changeRule(id, { enabled, days }) {
    return this.#exclusive(async () => {
      const rule = this.state.rules.find((r) => r.id === id);
      if (!rule) return { ok: false, reason: 'not-a-folder' };
      if (enabled && !rule.enabled) {
        // Files that arrived while the rule was off are not new: "from now on" means from now on.
        const entries = await this.disk.list(rule.path);
        if (!entries) return { ok: false, reason: 'unreadable' };
        rule.known = rules.snapshot(entries);
        rule.enabledAt = this.clock.now();
      }
      if (enabled !== undefined) rule.enabled = enabled;
      if (days !== undefined) rule.days = days;
      await this.store.save();
      return { ok: true };
    });
  }

  removeRule(id) {
    return this.#exclusive(async () => {
      this.state.rules = this.state.rules.filter((r) => r.id !== id);
      await this.store.save();
    });
  }

  async #scanFolders(now) {
    let unsettled = false;
    for (const rule of this.state.rules.filter((r) => r.enabled)) {
      const entries = await this.disk.list(rule.path);
      if (!entries) continue;
      const result = rules.scan(rule, entries, now);
      unsettled ||= result.unsettled;
      rule.known = result.known;
      for (const entry of result.fresh) {
        if (this.items.some((i) => sameIdentity(i, entry))) continue;
        const { info, ok } = await this.#examine(win.join(rule.path, entry.name));
        if (ok) this.#track(info, { term: 'rule', expiresAt: now + rule.days * DAY }, now, rule.id);
      }
    }
    return unsettled;
  }

  // ---- the check ----------------------------------------------------------

  async #refresh(item) {
    const found = await locate(item, this.disk);
    if (found.path) {
      item.path = found.path;
      item.name = win.basename(found.path);
    }
    const before = item.ask;
    if (LOST.includes(found.state)) item.ask = found.state;
    else if (found.state === 'unreadable') item.hold = 'unreadable';
    else {
      if (item.hold === 'unreadable') item.hold = null;
      if (LOST.includes(item.ask)) item.ask = null;
      // Moving a file somewhere else is a sign that it may have become important.
      if (found.state === 'moved') item.ask = 'moved';
      if (item.ask !== 'moved') item.ask = sameContent(item, found.stat) ? null : 'changed';
      item.seen = item.ask === 'changed' ? { size: found.stat.size, mtimeMs: found.stat.mtimeMs } : null;
    }
    // A new question needs a new reminder: the old one described a different situation.
    if (item.ask && item.ask !== before) item.reminder = null;
  }

  /** Looks at everything once. Returns what to remind about and what was moved. */
  check() {
    return this.#exclusive(async () => {
      const now = this.clock.now();
      const { meta } = this.state;
      const current = { now, uptime: this.clock.uptime(), bootId: this.clock.bootId() };

      if (safety.clockJumped(meta.clock, current, this.limits)) {
        this.#hold('clock');
        for (const item of this.items) item.reminder = null;
      }
      const afterBreak = !this.#started || now - meta.lastCheckAt > this.limits.breakAfter;
      this.#started = true;
      meta.clock = current;
      meta.lastCheckAt = now;

      for (const item of this.items) await this.#refresh(item);
      const unsettled = meta.holds.includes('clock') ? false : await this.#scanFolders(now);

      if (safety.needsBatchConfirm(this.items, now, afterBreak, this.limits)) this.#hold('batch');
      await this.store.save();

      const trashed = await this.#clean(now);
      return { trashed, remind: this.toRemind(), unsettled };
    });
  }

  /** Files whose reminder is due and has not been shown yet. */
  toRemind() {
    if (this.state.meta.holds.length > 0) return [];
    const now = this.clock.now();
    return this.items.filter((i) => !i.reminder && !LOST.includes(i.ask) && now >= this.#remindAt(i));
  }

  async #clean(now) {
    const trashed = [];
    for (const item of [...this.items]) {
      if (!safety.mayGoNow(item, now, this.state.meta, this.limits).ok) continue;
      const reason = await this.#trash(item);
      if (reason) {
        item.hold = reason;
        item.retryAt = now + this.limits.retryAfter;
      } else {
        this.#drop([item]);
        const entry = { id: item.id, name: item.name, folder: win.dirname(item.path), size: item.size, at: now };
        this.state.history.unshift(entry);
        trashed.push(entry);
      }
      // If this cannot be written down, nothing more is moved.
      await this.store.save();
    }
    return trashed;
  }

  /** Returns null after a successful move, or the reason why the file stayed. */
  async #trash(item) {
    try {
      const bin = await this.disk.bin(item.path);
      const info = await this.disk.inspect(item.path);
      const verdict = safety.mayTrash(item, info, bin, this.places);
      if (!verdict.ok) return verdict.reason;
      await this.disk.trash(item.path);
      return (await this.disk.stat(item.path)) === null ? null : 'trash-failed';
    } catch {
      return 'trash-failed';
    }
  }
}
