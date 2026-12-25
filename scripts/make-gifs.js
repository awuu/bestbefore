// Records the GIFs for the README from the running app, on sample files in a temporary folder.
// Run: node scripts/make-gifs.js [demo|look|folders|languages]
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import gifenc from 'gifenc';
import { DAY, entry, HOUR, launch, sampleFile, sandbox, saved, seed, until } from '../e2e/helpers.js';
import { sampleMedia, samplePdf } from '../e2e/media.js';

const { GIFEncoder, quantize } = gifenc;
const FPS = 14;
const BACKGROUND = [217, 228, 238];
const DOT = [23, 33, 43];

/** Few colours cover most of the interface. They are kept exactly, and the rest is chosen for the picture. */
function paint(canvas) {
  const pixels = new Uint32Array(canvas.buffer);
  const counts = new Map();
  for (const pixel of pixels) counts.set(pixel, (counts.get(pixel) ?? 0) + 1);
  const split = (pixel) => [pixel & 255, (pixel >> 8) & 255, (pixel >> 16) & 255];
  const common = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 110).map(([pixel]) => split(pixel));
  const palette = [...common, ...quantize(canvas, 140)];
  const nearest = new Map();
  for (const pixel of counts.keys()) {
    const [r, g, b] = split(pixel);
    let best = 0;
    let least = Infinity;
    for (let i = 0; i < palette.length && least > 0; i += 1) {
      const away = (palette[i][0] - r) ** 2 + (palette[i][1] - g) ** 2 + (palette[i][2] - b) ** 2;
      if (away < least) [best, least] = [i, away];
    }
    nearest.set(pixel, best);
  }
  return { palette, index: Uint8Array.from(pixels, (pixel) => nearest.get(pixel)) };
}

/** Collects what the windows show and where the pointer is, and later puts it together into pictures. */
class Recorder {
  events = [];

  constructor(app, width, height) {
    Object.assign(this, { app, width, height });
  }

  async watch(page, x, y) {
    const session = await page.context().newCDPSession(page);
    const view = { x, y, page, session };
    session.on('Page.screencastFrame', ({ data, sessionId }) => {
      if (!view.closed) this.events.push({ at: Date.now(), view, data });
      session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    // The recorder reports only changes, so the resting window is added first.
    this.events.push({ at: Date.now(), view, data: (await page.screenshot()).toString('base64') });
    await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    return view;
  }

  gone(view) {
    view.closed = true;
    this.events.push({ at: Date.now(), view, data: null });
  }

  /** Moves the drawn pointer and the real one together. */
  async move(view, x, y) {
    const from = this.pointer ?? { x: view.x + 210, y: view.y + 560 };
    const to = { x: view.x + x, y: view.y + y };
    for (let i = 1; i <= 8; i += 1) {
      const k = 1 - (1 - i / 8) ** 3;
      this.pointer = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      this.events.push({ at: Date.now(), pointer: { ...this.pointer } });
      await view.page.waitForTimeout(40);
    }
    await view.page.mouse.move(x, y);
  }

  async click(view, locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await this.move(view, x, y);
    await view.page.waitForTimeout(250);
    this.events.push({ at: Date.now(), pointer: { ...this.pointer, pressed: true } });
    await view.page.mouse.click(x, y);
    await view.page.waitForTimeout(160);
    this.events.push({ at: Date.now(), pointer: { ...this.pointer } });
  }

  hidePointer() {
    this.events.push({ at: Date.now(), pointer: null });
  }

  /** Leaves out the time in which only the computer works. */
  async skip(work) {
    const start = Date.now();
    const result = await work();
    this.events.push({ at: Date.now(), skipped: Date.now() - start });
    return result;
  }

  async #pixels(data) {
    const raw = await this.app.evaluate(({ nativeImage }, picture) => {
      const image = nativeImage.createFromBuffer(Buffer.from(picture, 'base64'));
      return { ...image.getSize(), bits: image.toBitmap().toString('base64') };
    }, data);
    return { ...raw, bits: Buffer.from(raw.bits, 'base64') };
  }

  async save(name) {
    const end = Date.now();
    const events = [...this.events].sort((a, b) => a.at - b.at);
    let cut = 0;
    for (const event of events) {
      if (event.skipped) cut += event.skipped;
      event.at -= cut;
    }
    const views = new Map();
    let pointer = null;
    let next = 0;
    let before = null;
    let waiting = null;
    const gif = GIFEncoder();
    let count = 0;
    const flush = () => {
      if (!waiting) return;
      gif.writeFrame(waiting.index, this.width, this.height, { palette: waiting.palette, transparent: true, transparentIndex: waiting.clear, dispose: 1, delay: waiting.delay });
      count += 1;
    };
    for (let at = events[0].at; at < end - cut; at += 1000 / FPS) {
      let changed = !before;
      for (; next < events.length && events[next].at <= at; next += 1) {
        const event = events[next];
        if (event.view) views.set(event.view, event.data);
        else if ('pointer' in event) ({ pointer } = event);
        changed = true;
      }
      if (!changed) {
        waiting.delay += 1000 / FPS;
        continue;
      }
      const canvas = await this.#compose(views, pointer);
      const { palette, index } = paint(canvas);
      const clear = palette.length;
      palette.push([0, 0, 0]);
      let same = Boolean(before);
      if (before) {
        const [now, old] = [new Uint32Array(canvas.buffer), new Uint32Array(before.buffer)];
        for (let i = 0; i < now.length; i += 1) {
          if (now[i] === old[i]) index[i] = clear;
          else same = false;
        }
      }
      if (same) {
        waiting.delay += 1000 / FPS;
        continue;
      }
      flush();
      waiting = { index, palette, clear, delay: 1000 / FPS };
      before = canvas;
    }
    flush();
    gif.finish();
    await writeFile(path.join(import.meta.dirname, '..', 'docs', `${name}.gif`), gif.bytes());
    console.log(`${name}: ${count} frames, ${this.width} x ${this.height}, ${((end - cut - events[0].at) / 1000).toFixed(1)} s, ${Math.round(gif.bytes().length / 1024)} kB`);
  }

  async #compose(views, pointer) {
    const { width, height } = this;
    const canvas = new Uint8Array(width * height * 4);
    for (let i = 0; i < canvas.length; i += 4) canvas.set([...BACKGROUND, 255], i);
    const radius = 14;
    for (const [view, data] of views) {
      if (!data) continue;
      if (view.data !== data) Object.assign(view, { data, image: await this.#pixels(data) });
      const { width: w, height: h, bits } = view.image;
      for (let y = 0; y < h && y + view.y < height; y += 1) {
        for (let x = 0; x < w && x + view.x < width; x += 1) {
          const dx = Math.max(radius - x - 0.5, x + 0.5 - (w - radius), 0);
          const dy = Math.max(radius - y - 0.5, y + 0.5 - (h - radius), 0);
          const cover = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(dx, dy)));
          const [from, to] = [(y * w + x) * 4, ((y + view.y) * width + x + view.x) * 4];
          for (let c = 0; c < 3; c += 1) canvas[to + c] = Math.round(bits[from + 2 - c] * cover + canvas[to + c] * (1 - cover));
        }
      }
    }
    if (pointer) {
      const size = pointer.pressed ? 9 : 12;
      for (let y = Math.floor(pointer.y - 15); y <= pointer.y + 15; y += 1) {
        for (let x = Math.floor(pointer.x - 15); x <= pointer.x + 15; x += 1) {
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          const away = Math.hypot(x - pointer.x, y - pointer.y);
          const ring = Math.min(1, Math.max(0, size + 2 - away));
          const dot = Math.min(1, Math.max(0, size - away)) * (pointer.pressed ? 0.85 : 0.5);
          const to = (y * width + x) * 4;
          for (let c = 0; c < 3; c += 1) {
            const under = canvas[to + c] * (1 - ring) + 255 * ring;
            canvas[to + c] = Math.round(under * (1 - dot) + DOT[c] * dot);
          }
        }
      }
    }
    return canvas;
  }
}

const PAD = 24;

async function start(box, { width, env } = {}) {
  const { app, page } = await launch(box, { args: ['--force-device-scale-factor=1'], env });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(500);
  const size = await page.evaluate(() => [innerWidth, innerHeight]);
  const recorder = new Recorder(app, width ?? size[0] + 2 * PAD, size[1] + 2 * PAD);
  const view = await recorder.watch(page, PAD, PAD);
  return { app, page, recorder, view, rest: (ms) => page.waitForTimeout(ms) };
}

const list = async (box) => [
  await entry(box, 'Desktop/screenshot.png', { from: -4 * DAY, to: 2.2 * DAY }),
  await entry(box, 'Downloads/installer.exe', { from: -DAY, to: 6 * DAY }),
  await entry(box, 'Documents/notes.docx', { from: -3 * DAY, to: 27 * DAY }),
];

const SCENES = {
  async demo(box) {
    await seed(box, { items: await list(box) });
    const file = await sampleFile(box, 'Downloads/invoice-sample.pdf');
    const { app, page, recorder, view, rest } = await start(box);
    const drag = (type) => view.session.send('Input.dispatchDragEvent', { type, x: 210, y: 340, data: { items: [], files: [file], dragOperationsMask: 7 } });
    await rest(700);
    await recorder.move(view, 210, 340);
    await drag('dragEnter');
    await drag('dragOver');
    await rest(1000);
    await drag('drop');
    await page.locator('.term').first().waitFor();
    await rest(700);
    await recorder.click(view, page.locator('.term[data-term="3d"]'));
    await rest(1500);
    recorder.hidePointer();
    const state = await page.evaluate(() => window.app.state());
    const added = state.items.find((i) => i.name === 'invoice-sample.pdf');
    Object.assign(added, { startedAt: Date.now() - 2 * DAY, expiresAt: Date.now() + 25 * HOUR });
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('changed', s), { ...state, remind: [added.id] });
    await rest(1600);
    await recorder.click(view, page.locator('dialog .button.primary'));
    await rest(400);
    recorder.hidePointer();
    await rest(1500);
    await recorder.save('demo');
    return app;
  },

  async look(box) {
    await seed(box, { items: [] });
    const { app, page } = await launch(box, { args: ['--force-device-scale-factor=1'] });
    const { png, webm } = await sampleMedia(page);
    const files = { 'Pictures/mountains.png': png, 'Downloads/holiday.webm': webm, 'Downloads/invoice-sample.pdf': samplePdf() };
    for (const [name, bytes] of Object.entries(files)) await writeFile(path.join(box.root, name), bytes);
    await page.evaluate((paths) => window.app.add({ paths, term: '7d' }), Object.keys(files).map((f) => path.join(box.root, f)));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.locator('.row').nth(2).waitFor();
    await page.waitForTimeout(700);
    await until(async () => (await saved(box)).meta.lastCheckAt > 0); // the check after adding would undo the change below
    await page.waitForTimeout(500);
    // The details show the folder, and the recording must not show the real name of anybody's home.
    const state = await page.evaluate(() => window.app.state());
    for (const item of state.items) item.path = item.path.replace(box.root, 'C:\\Users\\Sam');
    state.folders = Object.fromEntries(Object.entries(state.folders).map(([folder, name]) => [folder.replace(box.root.toLowerCase(), 'c:\\users\\sam'), name]));
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('changed', s), state);
    const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
    const recorder = new Recorder(app, w + 3 * PAD + 620, h + 2 * PAD);
    const view = await recorder.watch(page, PAD, PAD);
    await page.waitForTimeout(600);
    for (const name of ['mountains.png', 'holiday.webm', 'invoice-sample.pdf']) {
      await recorder.click(view, page.locator('.row', { hasText: name }));
      await page.waitForTimeout(600);
      if ((await page.locator('dialog').textContent()).includes(path.basename(box.root))) throw new Error('a real folder is visible');
      const opening = app.waitForEvent('window');
      await recorder.click(view, page.getByRole('button', { name: 'Quick look' }));
      const other = await opening;
      const size = await recorder.skip(async () => {
        await until(() => other.evaluate(() => document.querySelector('.look-stage')?.childElementCount > 0));
        await other.emulateMedia({ colorScheme: 'light' });
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=look')).setContentSize(620, 520));
        await other.waitForTimeout(500);
        await other.evaluate(() => { const v = document.querySelector('video'); if (v) { v.currentTime = 0; v.play(); } });
        return other.evaluate(() => [innerWidth, innerHeight]);
      });
      const shown = await recorder.watch(other, w + 2 * PAD, PAD + Math.round((h - size[1]) / 2));
      await page.waitForTimeout(2000);
      recorder.gone(shown);
      const closed = other.waitForEvent('close');
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('view=look')).close());
      await closed;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(450);
    }
    await recorder.save('look');
    return app;
  },

  async folders(box) {
    const { randomUUID } = await import('node:crypto');
    const rule = { id: randomUUID(), path: path.join(box.root, 'Downloads'), days: 7, enabled: false, known: { ids: {}, names: {} } };
    await seed(box, { items: [(await list(box))[0]], rules: [rule] });
    const { app, page, recorder, view, rest } = await start(box, { env: { BESTBEFORE_FAST: '1' } });
    await rest(700);
    await recorder.click(view, page.locator('.tabs .segment').nth(1));
    await rest(700);
    await recorder.click(view, page.locator('.rule .switch, .rule [role=switch]').first());
    await rest(800);
    await recorder.click(view, page.locator('.rule .segment').first());
    await rest(900);
    await recorder.click(view, page.locator('.tabs .segment').first());
    recorder.hidePointer();
    await rest(500);
    for (const name of ['setup-files.zip', 'poster.png']) {
      await recorder.skip(async () => {
        await sampleFile(box, `Downloads/${name}`); // dated two hours back: a file still being written would have to wait
        await page.locator('.row', { hasText: name }).waitFor({ timeout: 60_000 });
      });
      await rest(1100);
    }
    await rest(900);
    await recorder.save('folders');
    return app;
  },

  async languages(box) {
    await seed(box, { items: await list(box), settings: { theme: 'light' } });
    const { app, page, recorder, view, rest } = await start(box);
    await page.emulateMedia({ colorScheme: null });
    await rest(600);
    await recorder.click(view, page.locator('.head .icon-button').first());
    await rest(700);
    for (const [name, title] of [['Polski', 'Ustawienia'], ['Русский', 'Настройки'], ['简体中文', '设置']]) {
      await recorder.click(view, page.getByText(name, { exact: true }));
      await page.locator('h1', { hasText: title }).waitFor();
      await rest(900);
    }
    await recorder.click(view, page.getByText('English', { exact: true }));
    await page.locator('h1', { hasText: 'Settings' }).waitFor();
    await rest(500);
    await recorder.click(view, page.getByText('Dark', { exact: true }));
    await page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches);
    await rest(1100);
    await recorder.click(view, page.locator('.head .icon-button').first());
    recorder.hidePointer();
    await page.locator('h1', { hasText: 'Dates' }).waitFor();
    await rest(1800);
    await recorder.save('languages');
    return app;
  },
};

const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(SCENES);
for (const name of wanted) {
  const box = await sandbox();
  let app;
  try {
    app = await SCENES[name](box);
  } finally {
    await app?.close().catch(() => {});
    if (!app) process.exitCode = 1;
    await box.clean().catch(() => {});
  }
}
process.exit();
