import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DAY } from '../src/core/expiry.js';
import { Store } from '../src/core/store.js';
import { at, setup, tick } from './fakes.js';

const MAIN = 'C:\\data\\data.json';
const BACKUP = 'C:\\data\\data.backup.json';

async function filled() {
  const env = setup();
  env.disk.put(at('a.pdf'));
  env.disk.put(at('b.pdf'));
  await env.engine.add([at('a.pdf')], '3d');
  await env.engine.add([at('b.pdf')], '30d');
  env.clock.pass(2 * DAY);
  await tick(env.engine);
  return env;
}

async function reopen(env) {
  const next = setup({ clock: env.clock, fs: env.fs, disk: env.disk });
  return { ...next, status: await next.store.load() };
}

test('a first start has nothing to load', async () => {
  const env = setup();
  assert.equal(await env.store.load(), 'new');
});

test('data survives a restart', async () => {
  const env = await filled();
  const next = await reopen(env);
  assert.equal(next.status, 'ok');
  assert.deepEqual(next.store.state, env.store.state);
});

test('a damaged file: the list comes back from the backup, and nothing goes without a look', async () => {
  const env = await filled();
  env.fs.files.set(MAIN, '{"version":1,"items":[{"id"');
  const next = await reopen(env);
  assert.equal(next.status, 'restored');
  assert.equal(next.engine.items.length, 2);
  next.clock.pass(60 * DAY);
  await tick(next.engine);
  next.clock.pass(2 * DAY);
  await tick(next.engine);
  assert.equal(next.disk.trashed.length, 0);
  await next.engine.confirmHold('restored');
  await tick(next.engine);
  assert.equal(next.disk.trashed.length, 0, 'reminders start over');
});

test('both files damaged: they are kept aside and nothing is moved', async () => {
  const env = await filled();
  env.fs.files.set(MAIN, 'garbage');
  env.fs.files.set(BACKUP, '');
  const next = await reopen(env);
  assert.equal(next.status, 'damaged');
  assert.deepEqual(next.store.state.meta.holds, ['damaged']);
  assert.equal([...env.fs.files.keys()].filter((f) => f.includes('damaged')).length, 2);
});

test('one bad entry does not lose the others', async () => {
  const env = await filled();
  const data = JSON.parse(env.fs.files.get(MAIN));
  data.items[0].expiresAt = 'soon';
  env.fs.files.set(MAIN, JSON.stringify(data));
  env.fs.files.delete(BACKUP);
  const next = await reopen(env);
  assert.equal(next.status, 'restored');
  assert.deepEqual(next.engine.items.map((i) => i.name), ['b.pdf']);
});

test('a missing main file with a backup counts as restored', async () => {
  const env = await filled();
  env.fs.files.delete(MAIN);
  assert.equal((await reopen(env)).status, 'restored');
});

test('data from a newer version is never overwritten', async () => {
  const env = await filled();
  const text = JSON.stringify({ version: 99, items: 'other shape' });
  env.fs.files.set(MAIN, text);
  const next = await reopen(env);
  assert.equal(next.status, 'newer');
  await assert.rejects(next.engine.check());
  assert.equal(env.fs.files.get(MAIN), text);
});

test('when the list cannot be saved, no file is moved', async () => {
  const env = await filled();
  env.clock.pass(DAY);
  env.fs.full = true;
  await assert.rejects(env.engine.check());
  assert.equal(env.disk.trashed.length, 0);
});

test('a file held by another program for a moment does not stop saving', async () => {
  const env = await filled();
  const rename = env.fs.rename.bind(env.fs);
  let refusals = 3;
  env.fs.rename = async (from, to) => {
    if (refusals > 0) {
      refusals -= 1;
      throw Object.assign(new Error('held'), { code: 'EPERM' });
    }
    return rename(from, to);
  };
  await env.engine.check();
  assert.equal(refusals, 0);
});

test('works on a real disk, with a backup and no leftovers', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'bestbefore-store-'));
  try {
    const store = new Store(fsp, folder);
    assert.equal(await store.load(), 'new');
    store.state.settings.language = 'pl';
    await store.save();
    store.state.settings.language = 'ru';
    await store.save();
    assert.deepEqual((await readdir(folder)).sort(), ['data.backup.json', 'data.json']);
    assert.equal(JSON.parse(await readFile(path.join(folder, 'data.backup.json'), 'utf8')).settings.language, 'pl');
    await writeFile(path.join(folder, 'data.json'), 'x');
    const again = new Store(fsp, folder);
    assert.equal(await again.load(), 'restored');
    assert.equal(again.state.settings.language, 'pl');
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('many saves at the same moment do not disturb each other', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'bestbefore-store-'));
  try {
    const store = new Store(fsp, folder);
    for (let round = 0; round < 10; round += 1) {
      await Promise.all(Array.from({ length: 8 }, (_, i) => {
        store.state.settings.remindDays = round * 8 + i;
        return store.save();
      }));
      const again = new Store(fsp, folder);
      assert.equal(await again.load(), 'ok');
      assert.equal(again.state.settings.remindDays, round * 8 + 7);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('a failed save is reported and the next one still works', async () => {
  const { store, fs } = await filled();
  const real = fs.writeFile;
  fs.writeFile = () => Promise.reject(Object.assign(new Error('full'), { code: 'ENOSPC' }));
  await assert.rejects(store.save(), /full/);
  fs.writeFile = real;
  await store.save();
});
