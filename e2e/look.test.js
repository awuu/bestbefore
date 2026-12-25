// The quick look on real files: a picture, a film, a PDF, text, and files that must not be shown.
import assert from 'node:assert/strict';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launch, sampleFile, sandbox, saved, seed, until } from './helpers.js';
import { sampleMedia, samplePdf } from './media.js';

const when = (view, check) => until(() => view.evaluate(check), 15_000);

test('a quick look shows a picture, a film, a PDF and text, and changes nothing', async () => {
  const box = await sandbox();
  let app;
  try {
    await seed(box);
    const running = await launch(box);
    ({ app } = running);
    const { page, problems } = running;
    const { png, webm, mp4 } = await sampleMedia(page);
    const at = (name) => path.join(box.root, 'Pictures', name);
    const files = {
      'view.png': png, 'film.webm': webm, 'film.mp4': mp4, 'invoice.pdf': samplePdf(), 'notes.txt': 'Zażółć gęślą jaźń\n'.repeat(60),
      'page.html': '<script>document.title = "ran"</script>', 'broken.jpg': 'this is not a picture', 'other.bin': Buffer.alloc(5000),
    };
    for (const [name, content] of Object.entries(files)) await writeFile(at(name), content);
    const before = Object.fromEntries(await Promise.all(Object.keys(files).map(async (n) => [n, (await stat(at(n))).mtimeMs])));
    await page.evaluate((paths) => window.app.add({ paths, term: '30d' }), Object.keys(files).map(at));
    const items = await until(async () => { const { items: all } = await saved(box); return all.length === 8 && all; });
    const idOf = (name) => items.find((i) => i.name === name).id;
    const shots = process.env.BESTBEFORE_SHOTS;
    if (shots) await mkdir(shots, { recursive: true });

    async function look(name, check) {
      const opening = app.waitForEvent('window');
      await page.evaluate((id) => window.app.openLook(id), idOf(name));
      const view = await opening;
      view.setDefaultTimeout(15_000);
      await when(view, () => document.querySelector('.look-stage')?.childElementCount > 0);
      await check(view);
      if (shots) {
        await view.waitForTimeout(700);
        const picture = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=look')).webContents.capturePage()).toPNG().toString('base64'));
        await writeFile(path.join(shots, `${name}.png`), Buffer.from(picture, 'base64'));
      }
      const closed = view.waitForEvent('close');
      await app.evaluate(({ BrowserWindow }) => {
        const { webContents } = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('view=look'));
        webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      });
      await closed;
    }

    const refused = (view) => when(view, () => document.body.textContent.includes('cannot be shown here'));
    // Opened the way a person does it: from the details of the file.
    await page.locator('.row', { hasText: 'view.png' }).click();
    const opening = app.waitForEvent('window');
    await page.getByRole('button', { name: 'Quick look' }).click();
    const first = await opening;
    await when(first, () => document.querySelector('.look-stage img')?.naturalWidth === 1280);
    await page.keyboard.press('Escape');

    await look('view.png', (view) => when(view, () => document.querySelector('img')?.naturalWidth === 1280));
    for (const film of ['film.webm', 'film.mp4']) await look(film, async (view) => {
      await when(view, () => document.querySelector('video')?.currentTime > 0.3).catch(async () => {
        const state = await view.evaluate(() => {
          const v = document.querySelector('video');
          return v ? { time: v.currentTime, ready: v.readyState, network: v.networkState, paused: v.paused, ended: v.ended, length: v.duration, error: v.error?.message } : document.body.innerText;
        });
        assert.fail(`the film does not play: ${JSON.stringify(state)}, ${files[film].length} bytes`);
      });
      assert.equal(await view.evaluate(() => document.querySelector('video').videoWidth), 640);
    });
    await look('invoice.pdf', (view) => until(() => view.frames().some((f) => f.url().startsWith('chrome-extension://'))));
    await look('notes.txt', async (view) => assert.match(await view.locator('pre').textContent(), /^Zażółć gęślą jaźń/));
    await look('page.html', async (view) => {
      assert.equal(await view.locator('pre').textContent(), files['page.html']);
      assert.equal(await view.title(), 'page.html');
    });
    await look('broken.jpg', refused);
    await look('other.bin', refused);

    const status = (id) => page.evaluate((src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve('shown');
      image.onerror = () => resolve('refused');
      image.src = src;
    }), `bb://file/${id}`);
    assert.equal(await status(idOf('view.png')), 'shown');
    assert.equal(await status('00000000-0000-4000-8000-000000000000'), 'refused');
    assert.equal(await status(encodeURIComponent(at('view.png'))), 'refused');
    for (const name of Object.keys(files)) assert.equal((await stat(at(name))).mtimeMs, before[name], name);

    // Another file under the same name was never chosen by the user, so it is not shown as the chosen one.
    await rename(at('view.png'), at('kept.png'));
    await sampleFile(box, 'Pictures/view.png');
    await rm(at('kept.png'));
    assert.equal(await status(`${idOf('view.png')}?again`), 'refused');
    assert.deepEqual(problems.filter((p) => !/404|ERR_/.test(p)), []);
  } finally {
    await app?.close().catch(() => {});
    await box.clean();
  }
});
