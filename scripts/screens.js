// Screenshots of every view and state in all languages and both themes, for looking at them.
// Reports text that does not fit. One running app is reused: states are handed to the interface
// directly, so nothing on the disk is touched. Run: node scripts/screens.js [scale] [language ...]
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DAY, HOUR, launch, sampleFile, sandbox, seed } from '../e2e/helpers.js';

const [scale = '1', ...wanted] = process.argv.slice(2);
const languages = wanted.length ? wanted : ['en', 'pl', 'zh-CN', 'ru'];
const out = path.join(import.meta.dirname, '..', '.tmp', 'shots', scale);

const NAMES = {
  en: ['invoice-sample.pdf', 'screenshot.png', 'installer.exe', 'notes.docx', 'meeting-recording.mp4', 'photos.zip'],
  pl: ['faktura-test.pdf', 'zrzut-ekranu.png', 'instalator.exe', 'notatki.docx', 'nagranie-spotkania.mp4', 'zdjęcia.zip'],
  'zh-CN': ['发票样本.pdf', '屏幕截图.png', '安装程序.exe', '笔记.docx', '会议录像.mp4', '照片.zip'],
  ru: ['счёт-образец.pdf', 'снимок-экрана.png', 'установщик.exe', 'заметки.docx', 'запись-встречи.mp4', 'фотографии.zip'],
};
const HOME = 'C:\\Users\\Sam';
const folders = Object.fromEntries(['Downloads', 'Desktop', 'Documents', 'Pictures'].map((f) => [`${HOME}\\${f}`.toLowerCase(), f.toLowerCase()]));
const item = (folder, name, from, to, extra) => ({
  id: randomUUID(), path: `${HOME}\\${folder}\\${name}`, name, size: 1_240_000, mtimeMs: 1, term: '7d', ruleId: null,
  startedAt: Date.now() + from, expiresAt: Date.now() + to, reminder: null, ask: null, hold: null, retryAt: 0, batchOk: false, ...extra,
});
const shown = { reminder: { shownAt: Date.now() - HOUR } };

const list = (n) => [
  item('Downloads', n[0], -5 * HOUR, 3 * HOUR, { term: 'today' }), item('Desktop', n[1], -4 * DAY, 2.2 * DAY),
  item('Downloads', n[2], -DAY, 6 * DAY), item('Documents', n[3], -3 * DAY, 27 * DAY), item('Downloads', n[4], -20 * DAY, 9 * DAY),
];
const trouble = (n) => [
  item('Downloads', n[0], -6 * DAY, 5 * HOUR, { ask: 'changed', ...shown }), item('Documents', n[1], -6 * DAY, 6 * HOUR, { ask: 'moved', ...shown }),
  item('Downloads', n[2], -DAY, 5 * DAY, { ask: 'missing' }), item('Desktop', n[4], -DAY, 5 * DAY, { ask: 'replaced' }),
  item('Downloads', n[5], -8 * DAY, -HOUR, { hold: 'bin-off', ...shown }), item('Pictures', n[5], -8 * DAY, -HOUR, { hold: 'in-use', ...shown }),
  item('Downloads', `${'very-long-name-'.repeat(7)}${n[3]}`, -DAY, 20 * DAY),
];
const rules = [['Downloads', 7, true], ['Pictures', 30, false]].map(([f, days, enabled]) => ({ id: randomUUID(), path: `${HOME}\\${f}`, days, enabled }));
const past = (n) => n.map((name, i) => ({ id: String(i), name, folder: `${HOME}\\${i % 2 ? 'Desktop' : 'Downloads'}`, size: 1, at: Date.now() - (i * 1.4 + 0.3) * DAY }));

const problems = [];
function camera(page, prefix) {
  return async (name) => {
    await page.waitForTimeout(60);
    await page.screenshot({ path: path.join(out, `${prefix}-${name}.png`) });
    const wide = await page.evaluate(() => [...document.querySelectorAll('button, h1, h2, p, dd, dt, .meta, strong')]
      .filter((n) => n.offsetParent && !n.matches('.one-line') && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 6) && getComputedStyle(n).display !== 'inline' && !n.querySelector('.name'))
      .map((n) => n.textContent.slice(0, 50)));
    if (wide.length) problems.push(`${prefix}-${name}: ${wide.join(' | ')}`);
  };
}

async function main() {
  const box = await sandbox();
  const { app, page, problems: errors } = await launch(box, { args: [`--force-device-scale-factor=${scale}`] });
  const push = (state) => app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.send('changed', s), state);
  const tab = (n) => page.locator('.tabs .segment').nth(n).click();
  const escape = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' }); };
  await page.evaluate(() => window.app.settings({ language: 'en', background: false }));

  for (const language of languages) {
    const n = NAMES[language];
    await page.evaluate((l) => window.app.settings({ language: l }), language);
    const base = await page.evaluate(() => window.app.state());
    Object.assign(base, { folders, notifications: true, shortcut: { wanted: 'Super+Alt+E', active: 'Super+Alt+E' } });
    const empty = { ...base, items: [], rules: [], history: [], remind: [], holds: [] };
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const shot = camera(page, `${language}-${colorScheme}`);
      await push({ ...empty, settings: { ...base.settings, language: null, background: null }, systemLanguage: language });
      await page.waitForSelector('.choice');
      await shot('01-language');
      await push({ ...empty, settings: { ...base.settings, background: null } });
      await page.waitForSelector('.answer');
      await shot('02-background');
      await push(empty);
      await page.waitForSelector('.shell');
      await shot('03-empty');
      await tab(1); await shot('04-folders-empty');
      await page.locator('.empty .button').click(); await shot('05-folder-new');
      await tab(2); await shot('06-history-empty');
      await tab(0);
      const items = list(n);
      await push({ ...empty, items }); await shot('07-list');
      await page.locator('.row').nth(1).click(); await shot('08-detail');
      await page.locator('.actions .button').first().click(); await page.locator('.term-other').click(); await shot('09-calendar');
      await escape();
      await push({ ...empty, items: trouble(n) }); await shot('10-trouble');
      await page.locator('.row', { hasText: n[0] }).first().click(); await shot('11-changed'); await escape();
      await page.locator('.row').last().click(); await shot('12-long-name'); await escape();
      const late = Array.from({ length: 12 }, (_, i) => item('Downloads', `${i + 1}-${n[0]}`, -9 * DAY, -DAY));
      await push({ ...empty, items: late, holds: ['batch', 'clock'] }); await shot('13-batch-clock');
      await push({ ...empty, items: late, holds: ['restored', 'damaged', 'newer'] }); await shot('14-restored');
      await push({ ...empty, items, rules, history: past(n) });
      await tab(1); await shot('15-folders');
      await tab(2); await shot('16-history');
      await tab(0);
      await page.locator('.icon-button').first().click(); await shot('17-settings');
      await page.locator('.page').evaluate((p) => { p.scrollTop = 9999; }); await shot('18-settings-end');
      await push({ ...empty, items, notifications: false, author: { ...base.author, link: true }, settings: { ...base.settings, background: true }, shortcut: { wanted: 'Super+Alt+E', active: 'Control+Alt+Shift+E' } });
      await page.locator('.page').evaluate((p) => { p.scrollTop = 9999; }); await shot('19-settings-spare');
      await page.locator('.icon-button').first().click();
      await page.evaluate(() => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File(['x'], 'x.txt'));
        dispatchEvent(new DragEvent('dragenter', { dataTransfer }));
      });
      await shot('20-drop');
      await page.evaluate(() => dispatchEvent(new DragEvent('dragleave')));
      await push({ ...empty, items: items.slice(0, 3), remind: items.slice(0, 3).map((i) => i.id) });
      if (await page.locator('dialog').count()) { await shot('21-reminder'); await escape(); await page.waitForTimeout(1000); /* the app notes the reminder and sends its own state */ } else problems.push(`${language}: no reminder, window not in front`);
      await push(empty);
    }
  }
  problems.push(...errors.map((e) => `ERROR ${e}`));
  await app.close();
  await box.clean();
}

async function picker() {
  const box = await sandbox();
  await seed(box, { settings: { language: 'en' } });
  const file = await sampleFile(box, 'Downloads/invoice-sample.pdf');
  const { app, page, problems: errors } = await launch(box, {
    args: [`--force-device-scale-factor=${scale}`, '--add', file, path.join(process.env.SystemRoot, 'notepad.exe')],
  });
  for (const language of languages) {
    await page.evaluate((l) => window.app.settings({ language: l }), language);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.reload();
      await page.waitForSelector('.term');
      const shot = camera(page, `${language}-${colorScheme}`);
      await shot('22-picker');
      await page.locator('.term-other').click();
      await page.waitForTimeout(200);
      await shot('23-picker-calendar');
    }
  }
  problems.push(...errors.map((e) => `ERROR ${e}`));
  await app.close();
  await box.clean();
}

await mkdir(out, { recursive: true });
await Promise.all([main(), picker()]);
await writeFile(path.join(out, 'problems.txt'), problems.join('\n'));
console.log(problems.length ? problems.join('\n') : 'everything fits');
