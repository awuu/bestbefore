// Sixty days of ordinary life and bad luck, repeated with different random seeds. An independent
// referee keeps its own record and checks every single file that reaches the Recycle Bin.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { DAY, HOUR, MINUTE } from '../src/core/expiry.js';
import { DOWNLOADS, at, setup } from './fakes.js';

function random(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function live(seed) {
  const rnd = random(seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  let env = setup();
  const { clock, disk, fs } = env;
  const start = clock.now();
  disk.put(DOWNLOADS, { isFile: false, isFolder: true });
  for (let i = 0; i < 20; i += 1) disk.put(at(`old-${i}.txt`));
  await env.engine.addRule(DOWNLOADS, 7);

  // What the user was told and agreed to, by file ID. `real` is time that truly
  // passed and measures the reminder gap. A date is a calendar date, so it follows the wall clock.
  const promise = new Map();
  let real = 0;
  let counter = 0;
  const pass = (ms, how = 'pass') => { clock[how](ms); real += ms; };
  const agree = (ino, days) => promise.set(ino, { until: clock.now() + days * DAY, shown: null, edited: false });

  const judge = () => {
    for (const file of disk.trashed.splice(0)) {
      const p = promise.get(file.ino);
      const label = `seed ${seed}: ${file.path}`;
      assert.ok(p, `${label} never had a date`);
      assert.ok(!p.edited, `${label} was edited and nobody was asked`);
      assert.ok(p.shown !== null, `${label} went without a reminder`);
      assert.ok(real - p.shown >= DAY, `${label} went ${(real - p.shown) / HOUR} h after the reminder`);
      assert.ok(clock.now() >= p.until - HOUR, `${label} went before its date`);
      promise.delete(file.ino);
      judge.count += 1;
    }
  };
  judge.count = 0;

  const tracked = () => env.engine.items.filter((i) => disk.files.get(i.path)?.ino === i.ino);

  while (clock.now() - start < 60 * DAY && real < 60 * DAY) {
    const roll = rnd();
    const files = tracked();
    const item = files.length ? pick(files) : null;
    if (roll < 0.12) {
      const name = at(`file-${counter += 1}.pdf`);
      const file = disk.put(name);
      const [term, days] = pick([['3d', 3], ['7d', 7], ['30d', 30]]);
      await env.engine.add([name], term);
      agree(file.ino, days);
    } else if (roll < 0.17) {
      disk.put(at(`download-${counter += 1}.zip`));
    } else if (roll < 0.21 && item) {
      disk.edit(item.path);
      const p = promise.get(item.ino);
      if (p) p.edited = true;
    } else if (roll < 0.25 && item) {
      disk.move(item.path, `C:\\Users\\sam\\Documents\\${counter += 1}-${item.name}`);
    } else if (roll < 0.29 && item) {
      disk.files.delete(item.path);
      disk.put(item.path);
      promise.delete(item.ino);
    } else if (roll < 0.32 && item) {
      await env.engine.extend([item.id]);
      const p = promise.get(item.ino);
      if (p) agree(item.ino, Math.max(0, (p.until - clock.now()) / DAY) + 7);
    } else if (roll < 0.33) {
      clock.jump(pick([-40, -2, 3, 45]) * DAY);
    } else if (roll < 0.36) {
      pass(rnd() * 6 * DAY, 'powerOff');
      const next = setup({ clock, disk, fs });
      assert.notEqual(await next.store.load(), 'damaged');
      env = { ...env, ...next };
    } else if (roll < 0.37) {
      fs.files.set('C:\\data\\data.json', '{"half');
      const next = setup({ clock, disk, fs });
      assert.equal(await next.store.load(), 'restored');
      env = { ...env, ...next };
      // The backup may lack the last change. The user is asked to look at the restored dates,
      // so from here on those dates are the promise, and every reminder has to be shown again.
      for (const i of env.engine.items) {
        const p = promise.get(i.ino);
        if (p) Object.assign(p, { shown: null, until: i.expiresAt });
      }
    } else if (roll < 0.39 && item) {
      disk.files.get(item.path).inUse = rnd() < 0.5;
    }

    const known = new Set(env.engine.items.map((i) => i.ino));
    const { remind } = await env.engine.check();
    judge();
    for (const i of env.engine.items) if (!known.has(i.ino) && !promise.has(i.ino)) agree(i.ino, 7);
    if (remind.length && rnd() < 0.7) {
      await env.engine.markReminded(remind.map((i) => i.id));
      for (const i of remind) {
        const p = promise.get(i.ino);
        if (p) p.shown = real;
      }
    }
    for (const hold of [...env.store.state.meta.holds]) {
      if (rnd() < 0.2) {
        await env.engine.confirmHold(hold);
        if (hold === 'batch') {
          for (const i of env.engine.items) {
            const p = promise.get(i.ino);
            if (p && p.shown === null && i.reminder) p.shown = real;
          }
        }
      }
    }
    for (const i of tracked().filter((f) => f.ask && f.reminder)) {
      if (rnd() < 0.2) {
        await env.engine.letGo([i.id]);
        const p = promise.get(i.ino);
        if (p) p.edited = false;
      }
    }
    pass(pick([5, 5, 30, 60, 240]) * MINUTE);
  }
  for (let i = 0; i < 20; i += 1) assert.ok(disk.files.has(at(`old-${i}.txt`)), `seed ${seed}: an old file is gone`);
  return judge.count;
}

const LIVES = 40;
const WORKERS = 4;

if (isMainThread) {
  test(`60 days, ${LIVES} different lives: no file goes against the rules`, async () => {
    const parts = Array.from({ length: WORKERS }, (_, part) => new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { part } });
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () => reject(new Error(`part ${part} ended without a result`)));
    }));
    const moved = (await Promise.all(parts)).reduce((sum, count) => sum + count, 0);
    assert.ok(moved > 200, `only ${moved} files were moved, so the simulation proves little`);
  });
} else {
  let moved = 0;
  for (let seed = 1 + workerData.part; seed <= LIVES; seed += WORKERS) moved += await live(seed);
  parentPort.postMessage(moved);
}
