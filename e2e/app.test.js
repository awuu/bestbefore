// The real app, driven the way a person uses it. Only files created by the test are touched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, appendFile, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import electron from 'electron';
import { DAY, entry, HOUR, launch, sampleFile, sandbox, saved, seed, until } from './helpers.js';

const FAST = { BESTBEFORE_FAST: '1' };
const exists = (file) => access(file).then(() => true, () => false);

async function using(options, work) {
  const box = await sandbox();
  let running;
  try {
    if (options.seed) await seed(box, await options.seed(box));
    running = await launch(box, { env: options.env, args: options.args ? await options.args(box) : [] });
    running.page.setDefaultTimeout(20_000);
    await work({ box, ...running });
    assert.deepEqual(running.problems, []);
  } catch (error) {
    // Says why files stayed, which a timeout alone does not.
    const state = await saved(box).catch(() => null);
    for (const i of state?.items ?? []) console.error(`  ${i.name}: ask ${i.ask ?? '-'}, hold ${i.hold ?? '-'}`);
    console.error('  settings:', JSON.stringify(state?.settings), 'problems:', running?.problems);
    throw error;
  } finally {
    await running?.app.close().catch(() => {});
    await box.clean();
  }
}

/** Looks in the Recycle Bin for files that came from the folder of this test. */
async function recycledFrom(root) {
  const drive = path.parse(root).root;
  const found = [];
  for (const owner of await readdir(`${drive}$Recycle.Bin`)) {
    const folder = `${drive}$Recycle.Bin\\${owner}`;
    const names = await readdir(folder).catch(() => []);
    for (const name of names.filter((n) => n.startsWith('$I'))) {
      const info = await stat(path.join(folder, name)).catch(() => null);
      if (!info || Date.now() - info.mtimeMs > 10 * 60_000) continue;
      const original = (await readFile(path.join(folder, name))).subarray(28).toString('utf16le').replace(/\0.*$/s, '');
      if (original.toLowerCase().startsWith(root.toLowerCase()) && await exists(path.join(folder, name.replace('$I', '$R')))) found.push(original);
    }
  }
  return found;
}

/** Drops real files on the window, the way Explorer does it. */
async function drop(page, files) {
  const session = await page.context().newCDPSession(page);
  const data = { items: [], files, dragOperationsMask: 7 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await session.send('Input.dispatchDragEvent', { type, x: 200, y: 300, data });
}

test('first start: language, one question, a dropped file with a date, and nothing left after closing', async () => {
  await using({}, async ({ box, app, page }) => {
    await page.locator('.choice[lang=pl]').click();
    await page.locator('.button.primary').click();
    await page.getByText('Czy aplikacja ma działać w tle?').waitFor();
    await page.locator('.answer').nth(1).click();
    await page.getByText('Upuść tu pierwszy plik').waitFor();

    const file = await sampleFile(box, 'Downloads/umowa ąę 文 Ж.pdf');
    await drop(page, [file]);
    await page.locator('.term[data-term="7d"]').click();
    await page.locator('.row .name', { hasText: 'umowa ąę 文 Ж.pdf' }).waitFor();
    assert.match(await page.locator('.row .meta').textContent(), /^Pobrane, za 7 dni$/);

    const state = await saved(box);
    assert.equal(state.settings.language, 'pl');
    assert.equal(state.settings.background, false);
    assert.equal(state.items.length, 1);
    assert.ok(Math.abs(state.items[0].expiresAt - Date.now() - 7 * DAY) < 2 * HOUR);

    const process = app.process();
    const gone = new Promise((resolve) => { process.once('exit', resolve); });
    await page.evaluate(() => window.close());
    await gone;
    assert.equal(await exists(file), true);
  });
});

test('the whole path: reminder, the wait after it, the Recycle Bin, history', async () => {
  await using({
    env: FAST,
    seed: async (box) => ({ items: [await entry(box, 'Downloads/letter.pdf', { from: -HOUR, to: 13_000 }), await entry(box, 'Downloads/stays.pdf')] }),
  }, async ({ box, page }) => {
    const file = path.join(box.root, 'Downloads', 'letter.pdf');
    await page.locator('dialog .name', { hasText: 'letter.pdf' }).waitFor();
    await page.getByRole('button', { name: 'Let it go' }).click();
    const reminded = (await until(async () => (await saved(box)).items.find((i) => i.name === 'letter.pdf' && i.reminder))).reminder.shownAt;
    assert.equal(await exists(file), true);
    await until(async () => !(await exists(file)), 60_000);
    assert.ok(Date.now() - reminded >= 12_000, 'the file went before the waiting period was over');
    await until(async () => (await recycledFrom(box.root)).length === 1);
    assert.deepEqual(await recycledFrom(box.root), [file]);
    assert.equal(await exists(path.join(box.root, 'Downloads', 'stays.pdf')), true);
    await page.getByRole('tab', { name: 'History' }).click();
    await page.locator('.row .name', { hasText: 'letter.pdf' }).waitFor();
    assert.equal((await saved(box)).history[0].name, 'letter.pdf');
  });
});

test('edited, moved, replaced, missing and open files all stay', async () => {
  const due = { from: -9 * DAY, to: -HOUR, reminder: { shownAt: Date.now() - 2 * DAY } };
  const handles = [];
  await using({
    seed: async (box) => {
      const items = [];
      for (const name of ['edited', 'moved', 'replaced', 'missing', 'open', 'renamed']) items.push(await entry(box, `Downloads/${name}.txt`, due));
      const at = (n) => path.join(box.root, 'Downloads', `${n}.txt`);
      await appendFile(at('edited'), 'one more line');
      await rename(at('moved'), path.join(box.root, 'Documents', 'moved.txt'));
      await rename(at('renamed'), at('new name'));
      await rm(at('replaced'));
      await sampleFile(box, 'Downloads/replaced.txt', 10);
      await rm(at('missing'));
      handles.push(await open(at('open'), 'r'));
      return { items };
    },
  }, async ({ box, page }) => {
    const list = async () => Object.fromEntries((await saved(box)).items.map((i) => [i.name, i.ask ?? i.hold]));
    await until(async () => Object.keys(await list()).length === 5 && (await list())['open.txt']);
    assert.deepEqual(await list(), {
      'edited.txt': 'changed', 'moved.txt': 'moved', 'replaced.txt': 'replaced', 'missing.txt': 'missing', 'open.txt': 'in-use',
    });
    assert.deepEqual((await readdir(path.join(box.root, 'Downloads'))).sort(), ['edited.txt', 'open.txt', 'replaced.txt']);
    assert.deepEqual(await readdir(path.join(box.root, 'Documents')), ['moved.txt']);
    assert.deepEqual((await recycledFrom(box.root)).map((f) => path.basename(f)), ['new name.txt']);
    await page.locator('.view .meta', { hasText: 'Edited since you set the date' }).waitFor();
    await handles[0].close();
  });
});

test('a damaged data file brings back the list and holds everything until confirmed', async () => {
  await using({
    seed: async (box) => ({ items: [await entry(box, 'Downloads/a.txt', { from: -9 * DAY, to: -HOUR, reminder: { shownAt: Date.now() - 2 * DAY } })] }),
    args: async (box) => {
      await rename(path.join(box.data, 'data.json'), path.join(box.data, 'data.backup.json'));
      await appendFile(path.join(box.data, 'data.json'), '{"version":1,"ite');
      return [];
    },
  }, async ({ box, page }) => {
    await page.getByText('The list comes from a backup').waitFor();
    await until(async () => (await saved(box).catch(() => null))?.meta.holds.includes('restored'));
    assert.equal(await exists(path.join(box.root, 'Downloads', 'a.txt')), true);
    await page.getByRole('button', { name: 'The dates are right' }).click();
    await until(async () => (await saved(box)).meta.holds.length === 0);
    assert.equal(await exists(path.join(box.root, 'Downloads', 'a.txt')), true);
  });
});

test('twenty files from Explorer open one small window', async () => {
  await using({
    seed: async () => ({}),
    args: async (box) => ['--add', await sampleFile(box, 'Downloads/f1.txt')],
  }, async ({ box, app, page }) => {
    const env = { ...process.env, BESTBEFORE_DATA: box.data, BESTBEFORE_HOME: box.root, BESTBEFORE_NO_SYSTEM: '1', BESTBEFORE_QUIET: '1' };
    const root = path.join(import.meta.dirname, '..');
    const files = [];
    for (let i = 2; i <= 20; i += 1) files.push(await sampleFile(box, `Downloads/f${i}.txt`));
    // Five at a time keeps the computer usable. The app sees the same thing: many separate processes.
    const codes = [];
    while (files.length) {
      codes.push(...await Promise.all(files.splice(0, 5).map((file) => new Promise((resolve) => {
        spawn(electron, [root, '--add', file], { env, stdio: 'ignore' }).once('exit', resolve);
      }))));
    }
    assert.ok(codes.every((code) => code === 0));
    await page.getByText('How long do you need 20 files?').waitFor();
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
    await page.locator('.term[data-term="30d"]').click();
    await until(async () => (await saved(box)).items.length === 20);
  });
});

test('a new file in a watched folder gets a date by itself, an old one does not', async () => {
  await using({ env: FAST, seed: async (box) => { await sampleFile(box, 'Downloads/old.txt'); return {}; } }, async ({ box, app, page }) => {
    await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ filePaths: [folder] }); }, path.join(box.root, 'Downloads'));
    await page.getByRole('tab', { name: 'Folders' }).click();
    await page.getByRole('button', { name: 'Add a folder' }).click();
    await page.getByRole('button', { name: 'Choose a folder' }).click();
    await page.locator('.rule .name', { hasText: 'Downloads' }).waitFor();
    await sampleFile(box, 'Downloads/new.txt');
    await until(async () => (await saved(box)).items.length === 1);
    assert.equal((await saved(box)).items[0].name, 'new.txt');
  });
});

test('the interface is locked in: no Node, no network, no other files, no bad data', async () => {
  await using({ seed: async () => ({}) }, async ({ page, problems }) => {
    const result = await page.evaluate(async () => {
      const fails = async (work) => { try { await work(); return false; } catch { return true; } };
      return {
        node: typeof require + typeof process,
        network: await fails(() => fetch('https://example.com')),
        badTerm: await fails(() => window.app.add({ paths: ['C:\\a.txt'], term: 'never' })),
        relativePath: await fails(() => window.app.examine(['a.txt'])),
        extra: await fails(() => window.app.settings({ version: 2 })),
        shortcut: await fails(() => window.app.settings({ shortcut: 'Control+C' })),
        source: await new Promise((resolve) => {
          const script = document.createElement('script');
          script.type = 'module';
          script.src = 'bb://app/main/main.js';
          script.onload = () => resolve('loaded');
          script.onerror = () => resolve('refused');
          document.head.append(script);
        }),
      };
    });
    assert.deepEqual(result, {
      node: 'undefinedundefined', network: true, badTerm: true, relativePath: true, extra: true, shortcut: true, source: 'refused',
    });
    problems.length = 0; // the refusals above are reported in the console on purpose
  });
});

test('a new language reaches the whole window, even while something else is being saved', async () => {
  await using({ seed: async (box) => ({ items: [await entry(box, 'Desktop/a.txt')] }) }, async ({ page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const titles = { ru: 'Настройки', 'zh-CN': '设置', pl: 'Ustawienia', en: 'Settings' };
    for (let round = 0; round < 5; round++) {
      for (const [language, title] of Object.entries(titles)) {
        // Moving a date refreshes the window too. Some of these land in the middle of the change.
        await page.evaluate(async (code) => {
          const { items } = await window.app.state();
          const change = window.app.settings({ language: code });
          for (let i = 0; i < 8; i++) window.app.extend([items[0].id]);
          await change;
        }, language);
        await page.getByRole('heading', { name: title, exact: true }).waitFor({ timeout: 3000 });
      }
    }
  });
});

test('a refresh does not take the keyboard focus away', async () => {
  await using({
    seed: async (box) => ({
      items: [await entry(box, 'Desktop/a.txt'), await entry(box, 'Desktop/b.txt', { to: 40 * DAY })],
      rules: [{ id: '3f0c1a52-7d1e-4b7a-9c55-0d5f6a7b8c9d', path: path.join(box.root, 'Downloads'), days: 7, enabled: false, enabledAt: 0, known: { ids: {}, names: {} } }],
      history: [{ id: '8a4b2c61-1e2f-4d3a-8b7c-6e5d4c3b2a1f', name: 'old.txt', folder: box.root, size: 1, at: Date.now() - DAY }],
    }),
  }, async ({ page }) => {
    for (const [tab, target] of [['Dates', '.row'], ['Folders', '.switch'], ['History', '.view button']]) {
      await page.getByRole('tab', { name: tab }).click();
      await page.locator(target).last().focus();
      for (const remindDays of [2, 1]) await page.evaluate((days) => window.app.settings({ remindDays: days }), remindDays);
      await page.waitForTimeout(200);
      assert.equal(await page.locator(target).last().evaluate((node) => node === document.activeElement), true, tab);
    }
    await page.getByRole('tab', { name: 'Folders' }).click();
    await page.locator('.switch').press('Space');
    await page.locator('.switch[aria-checked=true]').waitFor();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.switch').evaluate((node) => node === document.activeElement), true, 'after switching');
  });
});

test('settings work: language without a restart, theme, and keyboard control', async () => {
  await using({ seed: async (box) => ({ items: [await entry(box, 'Desktop/a.txt')] }) }, async ({ box, app, page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Русский' }).click();
    await page.getByRole('heading', { name: 'Настройки' }).waitFor();
    await page.getByRole('radio', { name: 'Тёмное' }).click();
    await until(async () => (await saved(box)).settings.theme === 'dark');
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors), true);
    await page.getByRole('button', { name: 'Закрыть' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.row').focus();
    await page.keyboard.press('Enter');
    await page.locator('dialog[open]').waitFor();
    const before = (await saved(box)).items[0].expiresAt;
    await page.getByRole('button', { name: 'Продлить на 7 дней' }).press('Enter');
    await until(async () => (await saved(box)).items[0].expiresAt > before + 6 * DAY);
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'detached' });
  });
});

test('500 files: the list appears and scrolls without stutter', async () => {
  await using({
    seed: async (box) => {
      const one = await entry(box, 'Downloads/a.txt');
      const items = Array.from({ length: 500 }, (_, i) => ({
        ...one, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `file-${i}.txt`, expiresAt: one.expiresAt + i * HOUR,
      }));
      return { items };
    },
  }, async ({ page }) => {
    await until(async () => await page.locator('.row').count() === 500);
    const redraw = await page.evaluate(async () => {
      const state = await window.app.state();
      const start = performance.now();
      document.querySelector('.shell').update(state);
      return performance.now() - start;
    });
    const frames = await page.evaluate(() => new Promise((resolve) => {
      const pane = document.querySelector('.page');
      const times = [];
      let last = performance.now();
      const step = (now) => {
        times.push(now - last);
        last = now;
        pane.scrollTop += 160;
        if (times.length < 90) requestAnimationFrame(step); else resolve(times.slice(2).sort((a, b) => a - b));
      };
      requestAnimationFrame(step);
    }));
    console.log(`  500 rows: redraw ${redraw.toFixed(0)} ms, median frame ${frames[Math.floor(frames.length / 2)].toFixed(1)} ms, slowest ${frames.at(-1).toFixed(0)} ms`);
    assert.ok(redraw < 250);
    assert.ok(frames[Math.floor(frames.length / 2)] < 34);
  });
});
