// Records docs/demo.gif from the running app, on sample files in a temporary folder.
// Run: node scripts/make-gif.js
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import gifenc from 'gifenc';
import { DAY, entry, HOUR, launch, sampleFile, sandbox, seed } from '../e2e/helpers.js';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const box = await sandbox();
let app;
try {
  const items = [
    await entry(box, 'Desktop/screenshot.png', { from: -4 * DAY, to: 2.2 * DAY }),
    await entry(box, 'Downloads/installer.exe', { from: -DAY, to: 6 * DAY }),
    await entry(box, 'Documents/notes.docx', { from: -3 * DAY, to: 27 * DAY }),
  ];
  await seed(box, { items });
  const file = await sampleFile(box, 'Downloads/invoice-sample.pdf');
  const running = await launch(box, { args: ['--force-device-scale-factor=1'] });
  ({ app } = running);
  const { page } = running;
  await page.emulateMedia({ colorScheme: 'light' });
  const session = await page.context().newCDPSession(page);
  const frames = [];
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, at: metadata.timestamp });
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const drag = (type) => session.send('Input.dispatchDragEvent', { type, x: 210, y: 340, data: { items: [], files: [file], dragOperationsMask: 7 } });
  const rest = (ms) => page.waitForTimeout(ms);

  await rest(600);
  // The recorder reports only changes, so the resting list is added as the first picture.
  frames.push({ data: (await page.screenshot()).toString('base64'), at: Date.now() / 1000 });
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 2 });
  await rest(900);
  await drag('dragEnter');
  await drag('dragOver');
  await rest(1000);
  await drag('drop');
  await page.locator('.term').first().waitFor();
  await rest(700);
  await page.locator('.term[data-term="3d"]').hover();
  await rest(800);
  await page.locator('.term[data-term="3d"]').click();
  await rest(1400);
  const state = await page.evaluate(() => window.app.state());
  const added = state.items.find((i) => i.name === 'invoice-sample.pdf');
  Object.assign(added, { startedAt: Date.now() - 2 * DAY, expiresAt: Date.now() + 25 * HOUR });
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('changed', s), { ...state, remind: [added.id] });
  await rest(1500);
  await page.locator('dialog .button.primary').hover();
  await rest(500);
  await page.locator('dialog .button.primary').click();
  await rest(1600);
  await session.send('Page.stopScreencast');
  const end = Date.now() / 1000;

  const gif = GIFEncoder();
  let size;
  for (const [i, frame] of frames.entries()) {
    const next = frames[i + 1]?.at ?? Math.min(end, frame.at + 1.6);
    const raw = await app.evaluate(({ nativeImage }, data) => {
      const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
      return { ...image.getSize(), pixels: image.toBitmap().toString('base64') };
    }, frame.data);
    const pixels = Buffer.from(raw.pixels, 'base64');
    for (let p = 0; p < pixels.length; p += 4) [pixels[p], pixels[p + 2]] = [pixels[p + 2], pixels[p]];
    const palette = quantize(pixels, 256);
    // The palette is rounded, which turns white into grey. The colours of the interface are put back.
    for (const exact of [[255, 255, 255], [238, 243, 248], [226, 234, 241], [23, 33, 43]]) {
      const far = palette.map((c) => Math.max(...exact.map((v, i) => Math.abs(v - c[i]))));
      const nearest = far.indexOf(Math.min(...far));
      if (far[nearest] <= 8) palette[nearest] = exact;
    }
    gif.writeFrame(applyPalette(pixels, palette), raw.width, raw.height, { palette, delay: Math.max(20, Math.round((next - frame.at) * 1000)) });
    size = `${raw.width} x ${raw.height}`;
  }
  gif.finish();
  await writeFile(path.join(import.meta.dirname, '..', 'docs', 'demo.gif'), gif.bytes());
  console.log(`${frames.length} frames, ${size}, ${(end - frames[0].at).toFixed(1)} s, ${Math.round(gif.bytes().length / 1024)} kB`);
} finally {
  await app?.close().catch(() => {});
  await box.clean();
}
