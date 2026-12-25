// Reads files for the quick look. Reading only: nothing here can change a file.
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { nativeImage } from 'electron';
import { byteRange, lookOf, readableText, TEXT_LIMIT } from '../core/look.js';
import { disk } from './disk.js';
import * as win32 from './win32.js';

/** The file is still the one that got a date, and reading it does not download it from the cloud. */
async function sameFile(item) {
  if (!item || ['missing', 'replaced'].includes(item.ask)) return null;
  const now = await disk.stat(item.path);
  if (!now || now.error || now.dev !== item.dev || now.ino !== item.ino) return null;
  return win32.attributes(item.path)?.cloudOnly === false ? now : null;
}

async function thumbnail(file, size) {
  try {
    const image = await nativeImage.createThumbnailFromPath(file, { width: size, height: size });
    return image.isEmpty() ? null : image.toDataURL();
  } catch {
    return null;
  }
}

export async function smallPreview(item) {
  return await sameFile(item) ? thumbnail(item.path, 320) : null;
}

async function textOf(file, size, language) {
  const handle = await open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(size, TEXT_LIMIT)), 0);
    return readableText(buffer.subarray(0, bytesRead), language, size > TEXT_LIMIT);
  } finally {
    await handle.close();
  }
}

/** Everything the quick look window needs, apart from the bytes of pictures, films and PDF files. */
export async function describeLook(item, language) {
  const now = await sameFile(item);
  if (!now) return { kind: null, picture: null };
  const kind = lookOf(item.name)?.kind ?? null;
  if (kind === 'text') {
    const text = await textOf(item.path, now.size, language).catch(() => null);
    if (text !== null) return { kind, text, partial: now.size > TEXT_LIMIT, picture: null };
  }
  return { kind: kind === 'text' ? null : kind, picture: await thumbnail(item.path, 1024) };
}

/** Answers bb://file/<id>. The interface can name only an entry of the list, never a path. */
export async function serveFile(item, request) {
  const type = item && lookOf(item.name)?.type;
  const now = type && await sameFile(item);
  if (!now) return new Response(null, { status: 404 });
  const headers = {
    'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  };
  if (type === 'image/svg+xml') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  const range = byteRange(request.headers.get('range'), now.size);
  if (range === 'bad') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${now.size}` } });
  const { start, end } = range ?? { start: 0, end: now.size - 1 };
  headers['content-length'] = String(end - start + 1);
  if (range) headers['content-range'] = `bytes ${start}-${end}/${now.size}`;
  if (now.size === 0) return new Response(null, { headers });
  return new Response(Readable.toWeb(createReadStream(item.path, { start, end })), { status: range ? 206 : 200, headers });
}
