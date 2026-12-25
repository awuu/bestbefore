import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createTranslator, LANGUAGES, matchLanguage } from '../src/core/i18n.js';
import { exactDate, fileSize, whenInWords } from '../src/core/format.js';
import { DAY, HOUR } from '../src/core/expiry.js';

const root = new URL('../src/', import.meta.url);
const texts = {};
for (const code of Object.keys(LANGUAGES)) {
  texts[code] = JSON.parse(await readFile(new URL(`locales/${code}.json`, root), 'utf8'));
}
const forms = (text) => (typeof text === 'string' ? [text] : Object.values(text));
const holes = (text) => [...new Set(forms(text).flatMap((f) => f.match(/\{\w+\}/g) ?? []))].sort();

test('every language has the same keys and the same placeholders', () => {
  for (const code of Object.keys(LANGUAGES)) {
    assert.deepEqual(Object.keys(texts[code]).sort(), Object.keys(texts.en).sort(), code);
    for (const key of Object.keys(texts.en)) {
      assert.deepEqual(holes(texts[code][key]), holes(texts.en[key]), `${code} ${key}`);
      assert.ok(forms(texts[code][key]).every((f) => f.trim()), `${code} ${key} is empty`);
    }
  }
});

test('plural texts have every form their language needs', () => {
  for (const code of Object.keys(LANGUAGES)) {
    const needed = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    for (const [key, text] of Object.entries(texts[code])) {
      if (typeof text === 'object') for (const form of needed) assert.ok(text[form], `${code} ${key} ${form}`);
    }
  }
});

test('Polish and Russian numbers pick the right form', () => {
  const pl = createTranslator('pl', texts.pl);
  assert.deepEqual([1, 2, 5, 22].map((count) => pl('remind.title', { count })), [
    'Wkrótce zniknie 1 plik', 'Wkrótce znikną 2 pliki', 'Wkrótce zniknie 5 plików', 'Wkrótce znikną 22 pliki',
  ]);
  const ru = createTranslator('ru', texts.ru);
  assert.deepEqual([1, 3, 11, 21].map((count) => ru('folders.days', { count })), ['1 день', '3 дня', '11 дней', '21 день']);
});

test('every key used in the code exists, and every key is used', async () => {
  const files = (await readdir(root, { recursive: true })).filter((f) => /\.js$/.test(f));
  let code = '';
  for (const file of files) code += await readFile(new URL(file.replaceAll('\\', '/'), root), 'utf8');
  for (const [, key] of code.matchAll(/\bt\('([\w.-]+)'/g)) assert.ok(key in texts.en, `missing text: ${key}`);
  const built = [...code.matchAll(/`([\w.]+\.)\$\{/g)].map(([, start]) => start);
  for (const key of Object.keys(texts.en)) {
    assert.ok(code.includes(`'${key}'`) || built.some((start) => key.startsWith(start)), `unused text: ${key}`);
  }
});

test('system languages are matched to the four available ones', () => {
  assert.equal(matchLanguage(['pl-PL']), 'pl');
  assert.equal(matchLanguage(['zh-Hans-CN', 'en-US']), 'zh-CN');
  assert.equal(matchLanguage(['de-DE', 'ru-RU']), 'ru');
  assert.equal(matchLanguage(['fr']), 'en');
  assert.equal(matchLanguage([]), 'en');
});

test('moments are described in words', () => {
  const now = new Date(2026, 0, 5, 12, 0).getTime(); // a Monday
  const pl = (time) => whenInWords(time, now, 'pl', createTranslator('pl', texts.pl));
  assert.equal(pl(now + 3 * HOUR), 'za 3 godziny');
  assert.equal(pl(now + 10 * 60_000), 'za 10 minut');
  assert.equal(pl(now + DAY), 'jutro, 12:00');
  assert.equal(pl(now + 4 * DAY), 'w piątek');
  assert.equal(pl(now + 12 * DAY), 'za 12 dni');
  assert.equal(pl(now - DAY), 'lada chwila');
  assert.match(exactDate(now, 'ru'), /январ/);
  assert.doesNotMatch(exactDate(now, 'en', now), /2026/);
  assert.match(exactDate(now, 'en', now + 400 * DAY), /2026/);
  assert.equal(fileSize(1_500_000, 'en'), '1.5 MB');
  assert.equal(fileSize(21, 'en'), '1 kB');
  assert.equal(fileSize(0, 'en'), '0 kB');
});
