// The Windows calls, checked against real files in a folder this test creates itself.
import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, open, realpath, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import * as win32 from '../src/main/win32.js';

let folder;
before(async () => { folder = await realpath(await mkdtemp(path.join(os.tmpdir(), 'bestbefore-win32-'))); });
after(() => rm(folder, { recursive: true }));

const make = async (name) => {
  const file = path.join(folder, name);
  await writeFile(file, 'sample');
  return file;
};

test('a file is found by its ID after a rename and a move, with any characters in the name', async () => {
  const file = await make('zażółć 文件 файл.txt');
  const { ino } = await lstat(file, { bigint: true });
  const target = path.join(folder, 'inner', 'nowa nazwa.txt');
  await mkdir(path.dirname(target));
  await rename(file, target);
  assert.equal(win32.pathById(file, String(ino))?.toLowerCase(), target.toLowerCase());
});

test('an ID that does not exist finds nothing', async () => {
  const file = await make('known.txt');
  assert.equal(win32.pathById(file, '18446744073709551000'), null);
});

test('an open file is noticed, and is free again after closing', async () => {
  const file = await make('open.txt');
  const handle = await open(file, 'r+');
  assert.equal(win32.isInUse(file), true);
  await handle.close();
  assert.equal(win32.isInUse(file), false);
});

test('a plain file has no special attributes, a missing one has none at all', async () => {
  const file = await make('flags.txt');
  assert.deepEqual(win32.attributes(file), { hidden: false, system: false, cloudOnly: false });
  assert.equal(win32.attributes(path.join(folder, 'nothing')), null);
});

test('the disk with the test folder is local, a network path is not', () => {
  const volume = win32.volumeOf(folder);
  assert.equal(volume.kind, 'local');
  assert.equal(volume.fileSystem, 'NTFS');
  assert.equal(win32.volumeOf('\\\\server\\share\\a.txt').kind, 'network');
  assert.notEqual(win32.volumeOf('Q:\\a.txt').kind, 'local');
});

test('the usage of the Recycle Bin is a number', async () => {
  const bytes = await win32.binUsage(win32.volumeOf(folder).root);
  assert.equal(typeof bytes, 'number');
  assert.ok(bytes >= 0);
});

test('the boot number is stable', () => {
  assert.notEqual(win32.bootId(), 'unknown');
  assert.equal(win32.bootId(), win32.bootId());
});
