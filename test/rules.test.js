import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, HOUR, MINUTE } from '../src/core/expiry.js';
import { at, DOWNLOADS, setup, tick } from './fakes.js';

async function watched() {
  const env = setup();
  env.disk.put(DOWNLOADS, { isFile: false, isFolder: true });
  env.disk.put(at('old.docx'));
  const rule = await env.engine.addRule(DOWNLOADS, 7);
  assert.equal(rule.ok, true);
  return { ...env, rule };
}
const names = (engine) => engine.items.map((i) => i.name).sort();

test('only files that appear after the rule was made get a date', async () => {
  const { engine, disk, clock } = await watched();
  await tick(engine);
  assert.deepEqual(names(engine), []);
  disk.put(at('new.zip'));
  await tick(engine);
  assert.deepEqual(names(engine), ['new.zip']);
  assert.equal(engine.items[0].expiresAt, clock.now() + 7 * DAY);
});

test('an old document stays old when an editor replaces it, or when it is renamed', async () => {
  const { engine, disk } = await watched();
  disk.files.delete(at('old.docx'));
  disk.put(at('old.docx'));
  await tick(engine);
  disk.move(at('old.docx'), at('renamed.docx'));
  await tick(engine);
  disk.files.delete(at('renamed.docx'));
  disk.put(at('renamed.docx'));
  await tick(engine);
  assert.deepEqual(names(engine), []);
});

test('downloads in progress, placeholders and shortcuts are left alone', async () => {
  const { engine, disk, clock } = await watched();
  disk.put(at('film.mkv.crdownload'));
  disk.put(at('empty.pdf'), { size: 0 });
  disk.put(at('app.lnk'));
  disk.put(at('writing.iso'), { mtimeMs: clock.now() });
  const { unsettled } = await tick(engine);
  assert.equal(unsettled, true);
  assert.deepEqual(names(engine), []);
  disk.move(at('film.mkv.crdownload'), at('film.mkv'));
  clock.pass(2 * MINUTE);
  await tick(engine);
  assert.deepEqual(names(engine), ['film.mkv', 'writing.iso']);
});

test('taking the date off is final: the rule does not add the file again', async () => {
  const { engine, disk } = await watched();
  disk.put(at('new.zip'));
  await tick(engine);
  await engine.remove([engine.items[0].id]);
  await tick(engine);
  assert.deepEqual(names(engine), []);
});

test('files that arrive while a rule is off are not new when it is turned on again', async () => {
  const { engine, disk, rule } = await watched();
  await engine.changeRule(rule.id, { enabled: false });
  disk.put(at('meanwhile.zip'));
  await tick(engine);
  await engine.changeRule(rule.id, { enabled: true });
  await tick(engine);
  assert.deepEqual(names(engine), []);
});

test('a name is free again an hour after its file is gone', async () => {
  const { engine, disk, clock } = await watched();
  disk.files.delete(at('old.docx'));
  await tick(engine);
  clock.pass(2 * HOUR);
  await tick(engine);
  disk.put(at('old.docx'));
  await tick(engine);
  assert.deepEqual(names(engine), ['old.docx']);
});

test('blocked, duplicate and missing folders are refused, and a missing folder changes nothing', async () => {
  const { engine, disk } = await watched();
  disk.put('C:\\Windows', { isFile: false, isFolder: true });
  disk.put('C:\\', { isFile: false, isFolder: true });
  assert.equal((await engine.addRule('C:\\Windows', 7)).reason, 'blocked');
  assert.equal((await engine.addRule('C:\\', 7)).reason, 'blocked');
  assert.equal((await engine.addRule(DOWNLOADS, 7)).reason, 'rule-exists');
  assert.equal((await engine.addRule('C:\\nowhere', 7)).reason, 'not-a-folder');
  disk.files.delete(DOWNLOADS);
  await tick(engine);
  assert.equal(engine.state.rules.length, 1);
});
