import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byteRange, lookOf, readableText } from '../src/core/look.js';

test('pictures, films, sound, PDF and text can be shown, programs and web pages cannot run', () => {
  assert.equal(lookOf('photo.JPG').kind, 'image');
  assert.equal(lookOf('film.mp4').kind, 'video');
  assert.equal(lookOf('a.b.pdf').type, 'application/pdf');
  assert.deepEqual(lookOf('page.html'), { kind: 'text', type: null });
  for (const name of ['setup.exe', 'noextension', '.txt', 'a.pdf.zip', 'x.constructor']) assert.equal(lookOf(name), null, name);
});

test('a player can ask for a part of a file', () => {
  assert.equal(byteRange(null, 100), null);
  assert.deepEqual(byteRange('bytes=0-', 100), { start: 0, end: 99 });
  assert.deepEqual(byteRange('bytes=10-19', 100), { start: 10, end: 19 });
  assert.deepEqual(byteRange('bytes=90-900', 100), { start: 90, end: 99 });
  assert.deepEqual(byteRange('bytes=-5', 100), { start: 95, end: 99 });
  for (const header of ['bytes=100-', 'bytes=5-2', 'bytes=-', 'lines=1-2', 'bytes=0-1,4-5']) assert.equal(byteRange(header, 100), 'bad', header);
  assert.equal(byteRange('bytes=0-', 0), 'bad');
});

test('text is read in new and old encodings, and other data is not shown as text', () => {
  const utf8 = new TextEncoder().encode('zażółć 文 Ж');
  assert.equal(readableText(utf8, 'pl'), 'zażółć 文 Ж');
  assert.equal(readableText(Uint8Array.from([0xB9, 0x20, 0xEA]), 'pl'), 'ą ę');
  assert.equal(readableText(Uint8Array.from([0xFF, 0xFE, 0x41, 0x00]), 'en'), 'A');
  assert.equal(readableText(Uint8Array.from([0x4D, 0x5A, 0x00, 0x01]), 'en'), null);
  assert.equal(readableText(utf8.subarray(0, utf8.length - 1), 'en', true), 'zażółć 文 ');
});
