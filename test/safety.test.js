// One block per safety rule. Numbers match the list in the README.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DAY, HOUR, MINUTE } from '../src/core/expiry.js';
import { clockJumped } from '../src/core/safety.js';
import { at, DOWNLOADS, setup, tick } from './fakes.js';

/** A file whose reminder was shown and whose date is about to pass. */
async function ready(env, name = 'a.pdf', extra) {
  env.disk.put(at(name), extra);
  const [added] = await env.engine.add([at(name)], '3d');
  assert.equal(added.ok, true);
  env.clock.pass(2 * DAY);
  await tick(env.engine);
  env.clock.pass(DAY);
  return env.engine.items.find((i) => i.id === added.id);
}

test('a reminded, untouched file goes to the Recycle Bin and into the history', async () => {
  const env = setup();
  await ready(env);
  const { trashed } = await env.engine.check();
  assert.equal(trashed.length, 1);
  assert.deepEqual(env.disk.trashed.map((f) => f.path), [at('a.pdf')]);
  assert.equal(env.engine.items.length, 0);
  assert.equal(env.store.state.history[0].folder, DOWNLOADS);
});

describe('rule 1: only the Recycle Bin, and the file stays when it refuses', () => {
  test('a refused move keeps the file and the entry', async () => {
    const env = setup();
    const item = await ready(env);
    env.disk.trashFails = true;
    await env.engine.check();
    assert.ok(env.disk.files.has(at('a.pdf')));
    assert.equal(env.engine.items[0].id, item.id);
    assert.equal(env.engine.items[0].hold, 'trash-failed');
  });

  test('the source has no call that deletes files permanently', async () => {
    const { readdir, readFile } = await import('node:fs/promises');
    const root = new URL('../src/', import.meta.url);
    const files = (await readdir(root, { recursive: true })).filter((f) => /\.c?js$/.test(f));
    assert.ok(files.length > 5);
    for (const file of files) {
      const code = await readFile(new URL(file.replaceAll('\\', '/'), root), 'utf8');
      assert.doesNotMatch(code, /\b(unlink|unlinkSync|rmSync|rmdir|rmdirSync|DeleteFileW?|RemoveDirectoryW?)\b|\bfsp?\.rm\b/, file);
    }
  });
});

describe('rule 2: the Recycle Bin must be on and large enough', () => {
  for (const [reason, bin] of [
    ['bin-off', { known: true, enabled: false, capacity: 1e9, used: 0 }],
    ['bin-unknown', { known: false }],
    ['bin-unknown', null],
    ['bin-too-small', { known: true, enabled: true, capacity: 999, used: 0 }],
    ['bin-full', { known: true, enabled: true, capacity: 5000, used: 4500 }],
  ]) {
    test(`${reason}: ${JSON.stringify(bin)}`, async () => {
      const env = setup();
      await ready(env);
      env.disk.recycle = bin;
      await env.engine.check();
      assert.equal(env.disk.trashed.length, 0);
      assert.equal(env.engine.items[0].hold, reason);
    });
  }

  test('the file goes later, once the Recycle Bin works again', async () => {
    const env = setup();
    await ready(env);
    const good = env.disk.recycle;
    env.disk.recycle = null;
    await env.engine.check();
    env.disk.recycle = good;
    env.clock.pass(HOUR);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 1);
  });
});

describe('rule 3: local disks only', () => {
  const cases = [
    ['network', { volume: { kind: 'network', fileSystem: 'NTFS' } }],
    ['removable', { volume: { kind: 'removable', fileSystem: 'NTFS' } }],
    ['disk-unknown', { volume: null }],
    ['disk-format', { volume: { kind: 'local', fileSystem: 'exFAT' } }],
    ['cloud', { cloudOnly: true }],
  ];
  for (const [reason, extra] of cases) {
    test(`${reason} is refused when adding`, async () => {
      const { engine, disk } = setup();
      disk.put(at('x'), extra);
      const [result] = await engine.add([at('x')], '3d');
      assert.deepEqual([result.ok, result.reason], [false, reason]);
      assert.equal(engine.items.length, 0);
    });

    test(`${reason} is checked again before the file goes`, async () => {
      const env = setup();
      await ready(env);
      Object.assign(env.disk.files.get(at('a.pdf')), extra);
      await env.engine.check();
      assert.equal(env.disk.trashed.length, 0);
      assert.equal(env.engine.items[0].hold, reason);
    });
  }
});

describe('rule 4: blocked places', () => {
  const blocked = [
    ['C:\\Windows\\notepad.exe'], ['c:\\windows\\System32\\x.dll'], ['C:\\Program Files\\App\\a.exe'],
    ['C:\\Program Files (x86)\\App\\a.exe'], ['C:\\ProgramData\\x.txt'], ['C:\\Users\\sam\\AppData\\Local\\x.db'],
    ['D:\\Tools\\BestBefore\\BestBefore.exe'], ['C:\\$Recycle.Bin\\S-1\\$R1.pdf'],
    [at('app.lnk'), { shortcutTarget: 'C:\\Windows\\notepad.exe' }],
  ];
  for (const [file, extra] of blocked) {
    test(file, async () => {
      const { engine, disk } = setup();
      disk.put(file, extra);
      const [result] = await engine.add([file], '3d');
      assert.deepEqual([result.ok, result.reason], [false, 'blocked']);
    });
  }

  for (const [reason, extra] of [
    ['system', { system: true }], ['link', { isLink: true }], ['not-a-file', { isFile: false }],
    ['shortcut-unknown', { shortcutTarget: null }],
  ]) {
    test(`${reason} is refused`, async () => {
      const { engine, disk } = setup();
      disk.put(at('x'), extra);
      assert.equal((await engine.add([at('x')], '3d'))[0].reason, reason);
    });
  }

  test('a similar folder name is not blocked', async () => {
    const { engine, disk } = setup();
    disk.put('C:\\Windows-backup\\a.txt');
    assert.equal((await engine.add(['C:\\Windows-backup\\a.txt'], '3d'))[0].ok, true);
  });
});

describe('rule 5: a file is its ID, not its path', () => {
  test('another file under the same name is left alone', async () => {
    const env = setup();
    await ready(env);
    env.disk.put(at('a.pdf'));
    env.clock.pass(10 * DAY);
    await tick(env.engine);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
    assert.equal(env.engine.items[0].ask, 'replaced');
  });

  test('a file swapped in the last moment is left alone', async () => {
    const env = setup();
    await ready(env);
    const inspect = env.disk.inspect.bind(env.disk);
    env.disk.inspect = async (p) => ({ ...await inspect(p), ino: '999999' });
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
  });

  test('a renamed file keeps its date', async () => {
    const env = setup();
    await ready(env);
    env.disk.move(at('a.pdf'), at('b.pdf'));
    await env.engine.check();
    assert.deepEqual(env.disk.trashed.map((f) => f.path), [at('b.pdf')]);
  });

  test('a file moved to another folder is found, and asked about first', async () => {
    const env = setup();
    const item = await ready(env);
    env.disk.move(at('a.pdf'), 'C:\\Users\\sam\\Documents\\a.pdf');
    await tick(env.engine);
    assert.equal(env.engine.items[0].ask, 'moved');
    assert.equal(env.engine.items[0].path, 'C:\\Users\\sam\\Documents\\a.pdf');
    env.clock.pass(5 * DAY);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
    await env.engine.letGo([item.id]);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 1);
  });

  test('a missing file can come back, and "let it go" does nothing to it', async () => {
    const env = setup();
    const item = await ready(env);
    const file = env.disk.files.get(at('a.pdf'));
    env.disk.files.delete(at('a.pdf'));
    await env.engine.check();
    assert.equal(env.engine.items[0].ask, 'missing');
    await env.engine.letGo([item.id]);
    assert.equal(env.engine.items[0].ask, 'missing');
    env.disk.files.set(at('a.pdf'), file);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0, 'the return needs a new reminder');
  });
});

describe('rule 6: an edited file waits for an answer', () => {
  test('it stays until confirmed', async () => {
    const env = setup();
    const item = await ready(env);
    env.disk.edit(at('a.pdf'));
    for (let day = 0; day < 10; day += 1) {
      await tick(env.engine);
      env.clock.pass(DAY);
    }
    assert.equal(env.disk.trashed.length, 0);
    assert.equal(env.engine.items[0].ask, 'changed');
    await env.engine.letGo([item.id]);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 1);
  });

  test('an edit made after the question was shown is asked about again', async () => {
    const env = setup();
    const item = await ready(env);
    env.disk.edit(at('a.pdf'));
    await tick(env.engine);
    env.clock.pass(2 * DAY);
    env.disk.edit(at('a.pdf'));
    await env.engine.letGo([item.id]);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
    assert.equal(env.engine.items[0].ask, 'changed');
  });

  test('an edit in the last moment is noticed', async () => {
    const env = setup();
    await ready(env);
    const inspect = env.disk.inspect.bind(env.disk);
    env.disk.inspect = async (p) => ({ ...await inspect(p), size: 5 });
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
  });
});

describe('rule 7: at least 24 hours between the reminder and the move', () => {
  test('without a shown reminder nothing ever goes', async () => {
    const { engine, disk, clock } = setup();
    disk.put(at('a.pdf'));
    await engine.add([at('a.pdf')], '3d');
    for (let day = 0; day < 40; day += 1) {
      clock.pass(DAY);
      const { remind } = await tick(engine, { shown: false });
      assert.equal(remind.length, day >= 1 ? 1 : 0);
    }
    assert.equal(disk.trashed.length, 0);
  });

  test('after a holiday the 24 hours start when the reminder is shown', async () => {
    const { engine, disk, clock } = setup();
    disk.put(at('a.pdf'));
    await engine.add([at('a.pdf')], '3d');
    clock.powerOff(20 * DAY);
    await tick(engine);
    clock.pass(DAY - MINUTE);
    await tick(engine);
    assert.equal(disk.trashed.length, 0);
    clock.pass(MINUTE);
    await tick(engine);
    assert.equal(disk.trashed.length, 1);
  });

  test('"today" is reminded an hour before', async () => {
    const { engine, disk, clock } = setup();
    disk.put(at('a.pdf'));
    await engine.add([at('a.pdf')], 'today');
    clock.pass(10 * HOUR + 58 * MINUTE);
    assert.equal((await tick(engine)).remind.length, 0);
    clock.pass(MINUTE);
    assert.equal((await tick(engine)).remind.length, 1);
    clock.pass(59 * MINUTE);
    await tick(engine);
    assert.equal(disk.trashed.length, 0);
    clock.pass(MINUTE);
    await tick(engine);
    assert.equal(disk.trashed.length, 1);
  });

  test('keeping a file longer cancels the old reminder', async () => {
    const env = setup();
    const item = await ready(env);
    await env.engine.extend([item.id]);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
    assert.equal(env.engine.items[0].reminder, null);
  });

  test('a reminder from the future does not count', async () => {
    const env = setup();
    const item = await ready(env);
    item.reminder.shownAt = env.clock.now() + DAY;
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
  });
});

describe('rule 8: more than 10 overdue files after a break', () => {
  async function overdue(count) {
    const env = setup();
    const paths = Array.from({ length: count }, (_, i) => at(`f${i}.txt`));
    for (const p of paths) env.disk.put(p);
    await env.engine.add(paths, '3d');
    env.clock.pass(2 * DAY);
    await tick(env.engine);
    env.clock.powerOff(5 * DAY);
    return env;
  }

  test('10 go normally', async () => {
    const env = await overdue(10);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 10);
  });

  test('11 wait for one confirmation', async () => {
    const env = await overdue(11);
    for (let i = 0; i < 100; i += 1) {
      await tick(env.engine);
      env.clock.pass(HOUR / 2);
    }
    assert.equal(env.disk.trashed.length, 0);
    assert.deepEqual(env.store.state.meta.holds, ['batch']);
    await env.engine.confirmHold('batch');
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 11);
  });

  test('confirming does not skip the 24 hours for files nobody was reminded about', async () => {
    const env = setup();
    const paths = Array.from({ length: 12 }, (_, i) => at(`f${i}.txt`));
    for (const p of paths) env.disk.put(p);
    await env.engine.add(paths, '3d');
    env.clock.powerOff(9 * DAY);
    await tick(env.engine);
    await env.engine.confirmHold('batch');
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 0);
    env.clock.powerOff(DAY);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 12, 'the answer is remembered after the next break');
  });

  test('files that expire together while the app is running need no extra question', async () => {
    const env = await overdue(0);
    const paths = Array.from({ length: 20 }, (_, i) => at(`g${i}.txt`));
    for (const p of paths) env.disk.put(p);
    await env.engine.add(paths, '3d');
    for (let i = 0; i < 4 * 24 * 2; i += 1) {
      await tick(env.engine);
      env.clock.pass(HOUR / 2);
    }
    assert.equal(env.disk.trashed.length, 20);
  });
});

describe('rule 9: a clock that jumps forward', () => {
  test('more than a day stops everything until the date is confirmed', async () => {
    const env = setup();
    env.disk.put(at('a.pdf'));
    await env.engine.add([at('a.pdf')], '3d');
    env.clock.pass(2 * DAY);
    await tick(env.engine);
    env.clock.jump(30 * DAY);
    await tick(env.engine);
    env.clock.pass(5 * DAY);
    await tick(env.engine);
    assert.equal(env.disk.trashed.length, 0);
    assert.ok(env.store.state.meta.holds.includes('clock'));
    await env.engine.confirmHold('clock');
    await tick(env.engine);
    assert.equal(env.disk.trashed.length, 0, 'a reminder from before the jump is worthless');
    env.clock.pass(DAY);
    await tick(env.engine);
    assert.equal(env.disk.trashed.length, 1);
  });

  test('sleep, small corrections, going back and a restart are not jumps', () => {
    const before = { now: 100 * DAY, uptime: DAY, bootId: 'a' };
    assert.equal(clockJumped(before, { now: 103 * DAY, uptime: 4 * DAY, bootId: 'a' }), false);
    assert.equal(clockJumped(before, { now: 100 * DAY + 2 * HOUR, uptime: DAY, bootId: 'a' }), false);
    assert.equal(clockJumped(before, { now: 50 * DAY, uptime: DAY, bootId: 'a' }), false);
    assert.equal(clockJumped(before, { now: 200 * DAY, uptime: 2 * DAY, bootId: 'b' }), false);
    assert.equal(clockJumped(null, before), false);
    assert.equal(clockJumped(before, { now: 102 * DAY, uptime: DAY, bootId: 'a' }), true);
  });
});

describe('rule 10: a file open in another program', () => {
  test('is retried at most once an hour', async () => {
    const env = setup();
    await ready(env);
    const file = env.disk.files.get(at('a.pdf'));
    file.inUse = true;
    let tries = 0;
    const inspect = env.disk.inspect.bind(env.disk);
    env.disk.inspect = async (p) => { tries += 1; return inspect(p); };
    for (let i = 0; i < 36; i += 1) {
      await env.engine.check();
      env.clock.pass(5 * MINUTE);
    }
    assert.equal(tries, 3);
    assert.equal(env.engine.items[0].hold, 'in-use');
    file.inUse = false;
    env.clock.pass(HOUR);
    await env.engine.check();
    assert.equal(env.disk.trashed.length, 1);
  });
});
