// Starts the real app with its own data folder and its own home, both created here and removed after.
import { lstat, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import electron from 'electron';
import { _electron } from 'playwright-core';
import { emptyState } from '../src/core/store.js';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const ROOT = path.join(import.meta.dirname, '..');
// A window beyond the edge of the screen would count as hidden, and its page would stop drawing.
const VISIBLE = ['--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows'];

// Not the system temp folder: that one lies in AppData, where the app rightly refuses to work.
export async function sandbox(base = process.env.RUNNER_TEMP ?? os.homedir()) {
  const root = await mkdtemp(path.join(base, 'bestbefore-e2e-'));
  const data = path.join(root, 'data');
  for (const folder of ['data', 'Downloads', 'Desktop', 'Documents', 'Pictures']) await mkdir(path.join(root, folder));
  return { root, data, clean: () => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

export async function sampleFile(box, name, bytes = 24_000) {
  const file = path.join(box.root, name);
  await writeFile(file, Buffer.alloc(bytes, 'BestBefore '));
  const past = new Date(Date.now() - 2 * HOUR);
  await utimes(file, past, past);
  return file;
}

/** An entry as the app would have saved it. Times are in milliseconds relative to now. */
export async function entry(box, name, { from = -DAY, to = 5 * DAY, bytes, gone, ...extra } = {}) {
  const file = await sampleFile(box, name, bytes);
  const stat = await lstat(file, { bigint: true });
  if (gone) await rm(file);
  const now = Date.now();
  return {
    id: randomUUID(), path: file, name: path.basename(file), dev: String(stat.dev), ino: String(stat.ino),
    size: Number(stat.size), mtimeMs: Number(stat.mtimeMs), term: '7d', startedAt: now + from, expiresAt: now + to,
    ruleId: null, reminder: null, ask: null, seen: null, hold: null, retryAt: 0, batchOk: false, ...extra,
  };
}

export async function seed(box, { items = [], history = [], rules = [], settings = {}, meta = {} } = {}) {
  const state = emptyState();
  Object.assign(state, { items, history, rules });
  Object.assign(state.settings, { language: 'en', background: false, contextMenu: false }, settings);
  Object.assign(state.meta, meta);
  await writeFile(path.join(box.data, 'data.json'), JSON.stringify(state));
}

export const saved = async (box) => JSON.parse(await readFile(path.join(box.data, 'data.json'), 'utf8'));

export async function launch(box, { args = [], env = {} } = {}) {
  const app = await _electron.launch({
    executablePath: electron,
    args: [...VISIBLE, ROOT, ...args],
    env: { ...process.env, BESTBEFORE_DATA: box.data, BESTBEFORE_HOME: box.root, BESTBEFORE_NO_SYSTEM: '1', BESTBEFORE_QUIET: '1', ...env },
  });
  const page = await app.firstWindow();
  // The window stays out of sight, but acts as if somebody was looking at it.
  await (await page.context().newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  await page.waitForFunction(() => document.querySelector('.shell, .welcome, .picker')?.childElementCount > 0);
  await page.evaluate(() => document.fonts.ready);
  return { app, page, problems };
}

export async function until(check, timeout = 30_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`gave up waiting: ${check}`);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
}
