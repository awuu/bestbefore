// The list of files, the details of one file, and the questions the app has to ask.
import { freshness, groupItems, needsAnswer, removalAt, stage } from '../core/expiry.js';
import { exactDate, fileSize, whenInWords } from '../core/format.js';
import { lookOf } from '../core/look.js';
import { button, calm, el, fold, ring, sheet } from './dom.js';
import { icon, kindOf } from './icons.js';
import { termChooser } from './term.js';

const SPRING = 'linear(0, .36 12%, .8 26%, 1.02 40%, 1.045 50%, 1.02 66%, 1)';
const dirname = (file) => file.slice(0, file.lastIndexOf('\\'));

export function placeName(folder, { state, t }) {
  const known = state.folders[folder.toLowerCase()];
  return known ? t(`folder.${known}`) : folder.split('\\').filter(Boolean).pop();
}

/** What is wrong with a file, in words, or null. */
function trouble(item, { t }) {
  if (item.ask) return t(`ask.${item.ask}`);
  if (item.hold) return t(`reason.${item.hold}`);
  return null;
}

function describe(item, context) {
  const now = Date.now();
  const { state, t } = context;
  const lost = item.ask === 'missing' || item.ask === 'replaced';
  const level = lost ? 0 : freshness(item, now);
  const mood = lost ? 'lost' : stage(item, now);
  const when = whenInWords(removalAt(item, now, state.limits), now, state.settings.language, t);
  return { level, mood, when, lost, place: placeName(dirname(item.path), context) };
}

function fileRow(item, context) {
  const mark = ring();
  const name = el('span', { class: 'name' });
  const meta = el('span', { class: 'meta' });
  const main = el('button', { type: 'button', class: 'row', onclick: () => openFile(item.id, context) },
    mark, el('span', { class: 'row-text' }, name, meta));
  const node = el('li', { 'data-id': item.id }, main);
  node.update = (next) => {
    const { t } = context;
    const info = describe(next, context);
    const issue = trouble(next, context);
    if (node.dataset.kind !== kindOf(next.name)) {
      node.dataset.kind = kindOf(next.name);
      mark.querySelector('.icon')?.remove();
      mark.append(icon(node.dataset.kind, 20));
    }
    mark.set(info.level, info.mood);
    name.textContent = next.name;
    const text = issue ?? t('row.meta', { place: info.place, when: info.when });
    meta.textContent = text;
    meta.classList.toggle('issue', Boolean(issue));
    main.title = next.name;
    main.setAttribute('aria-label', t('row.label', {
      name: next.name, meta: text, state: info.lost ? '' : t(`stage.${info.mood}`),
    }));
  };
  return node;
}

export function filesView(context) {
  const rows = new Map();
  const sections = new Map();
  const list = el('div', { class: 'list' });
  const notices = el('div', { class: 'notices' });
  const empty = el('div', { class: 'empty' });
  const node = el('div', { class: 'view' }, notices, list, empty);
  let first = true;

  function section(name) {
    if (!sections.has(name)) {
      const title = el('h2', {});
      const items = el('ul', { class: 'surface' });
      const box = el('section', {}, title, items);
      box.items = items;
      box.heading = title;
      sections.set(name, box);
    }
    return sections.get(name);
  }

  node.update = () => {
    const { state, t } = context;
    const groups = groupItems(state.items, Date.now(), state.limits);
    const seen = new Set();
    for (const [name, items] of Object.entries(groups)) {
      const box = section(name);
      box.heading.textContent = t(`group.${name}`);
      items.forEach((item, index) => {
        seen.add(item.id);
        let row = rows.get(item.id);
        const added = !row;
        if (added) {
          row = fileRow(item, context);
          rows.set(item.id, row);
        }
        row.update(item);
        if (box.items.children[index] !== row) box.items.insertBefore(row, box.items.children[index] ?? null);
        if (added && !first && !calm()) {
          row.animate([{ transform: 'translateY(-14px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }],
            { duration: 340, easing: SPRING });
        }
      });
    }
    for (const [id, row] of rows) {
      if (seen.has(id)) continue;
      rows.delete(id);
      if (first) row.remove(); else fold(row);
    }
    // Taking a section out and putting it back would drop the keyboard focus, so they move only when the order is wrong.
    const wanted = Object.keys(groups).filter((name) => groups[name].length).map((name) => sections.get(name));
    const present = [...list.children].filter((box) => wanted.includes(box));
    if (wanted.some((box, index) => box !== present[index])) list.append(...wanted);
    for (const name of Object.keys(groups)) {
      const box = sections.get(name);
      if (!groups[name].length) setTimeout(() => { if (!box.items.querySelector('li:not([inert])')) box.remove(); }, first || calm() ? 0 : 250);
    }
    drawNotices();
    drawEmpty();
    first = false;
  };

  function drawNotices() {
    const { state, t } = context;
    const key = JSON.stringify([state.holds, state.settings.language, state.items.length]);
    if (notices.dataset.key === key) return;
    const more = state.holds.length > notices.childElementCount;
    notices.dataset.key = key;
    const late = state.items.filter((i) => i.expiresAt <= Date.now() && !['missing', 'replaced'].includes(i.ask));
    notices.replaceChildren(...state.holds.map((hold) => el('section', { class: 'notice surface', role: 'alert' },
      el('h2', {}, t(`hold.${hold}.title`, { count: late.length })),
      el('p', {}, t(`hold.${hold}.body`, { date: exactDate(Date.now(), state.settings.language) })),
      hold !== 'newer' && button(t(`hold.${hold}.yes`), () => app.confirmHold(hold), { kind: 'primary' }),
      hold === 'batch' && button(t('hold.batch.no'), () => app.extend(late.map((i) => i.id)), { kind: 'soft' }))));
    if (more) node.parentElement?.scrollTo({ top: 0 });
  }

  function drawEmpty() {
    const { state, t } = context;
    const show = state.items.length === 0;
    empty.hidden = !show;
    if (!show || empty.dataset.language === state.settings.language) return;
    empty.dataset.language = state.settings.language;
    const mark = ring(112);
    mark.set(0.82, 'fresh');
    mark.append(icon('plus', 34));
    empty.replaceChildren(mark, el('h2', {}, t('empty.title')), el('p', {}, t('empty.body')),
      button(t('empty.choose'), context.chooseFiles, { kind: 'primary' }));
  }
  return node;
}

// ---- one file -------------------------------------------------------------------

export function openFile(id, context) {
  let changing = false;
  let preview;
  let drawn = '';
  const mark = ring(104);
  const face = el('span', { class: 'face' });
  mark.append(face);
  const looker = el('button', { type: 'button', class: 'looker', onclick: () => app.openLook(id) }, mark, el('span', { class: 'looker-eye' }, icon('eye', 18)));
  const find = () => context.state.items.find((i) => i.id === id);
  if (!find()) return;
  let lookable = lookOf(find().name) !== null;

  const node = sheet(find().name, (close) => {
    const item = find();
    if (!item) return null;
    const { state, t } = context;
    const { language } = state.settings;
    const info = describe(item, context);
    const key = JSON.stringify([item, info, changing, language]);
    if (key === drawn) return false;
    drawn = key;
    if (changing) {
      const chooser = termChooser({
        language, t, onchoose: async (term, date) => { changing = false; await app.setTerm({ id, term, date }); node.refresh(); },
      });
      setTimeout(chooser.start);
      return [el('h2', { class: 'sheet-title' }, t('detail.change')), chooser];
    }

    mark.set(info.level, info.mood);
    if (!preview) {
      face.append(icon(kindOf(item.name), 40));
      preview = app.preview(id);
      preview.then((url) => {
        if (!url) return;
        face.replaceChildren(el('img', { src: url, alt: '' }));
        lookable = true;
        looker.disabled = info.lost;
      });
    }

    looker.disabled = info.lost || !lookable;
    looker.title = t('look.open');
    looker.setAttribute('aria-label', t('look.open'));

    const facts = [[t('detail.place'), dirname(item.path)]];
    // While a question or an obstacle is open, no moment can be promised.
    const stuck = Boolean(item.ask || (item.hold && item.hold !== 'in-use'));
    if (!stuck) facts.push([t('detail.goes'), exactDate(removalAt(item, Date.now(), state.limits), language, Date.now())]);
    if (!info.lost) facts.push([t('detail.size'), fileSize(item.size, language)]);
    const act = (work, stay) => async () => { await work(); if (!stay) close(); };
    const asks = item.ask && !info.lost && needsAnswer({ ...item, hold: null }, Date.now(), state.limits);
    const question = item.ask ? t(`question.${item.ask}`) : item.hold && t(`reason.${item.hold}`);

    return [
      el('div', { class: 'detail-head' }, looker, el('h2', { class: 'sheet-title' }, item.name),
        !stuck && el('span', { class: 'stage', 'data-stage': info.mood }, `${t(`stage.${info.mood}`)}, ${info.when}`)),
      question && el('p', { class: 'question' }, question),
      el('dl', { class: 'facts surface' }, facts.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      !info.lost && button(t('action.extend'), act(() => app.extend([id]), true), { kind: 'primary', autofocus: true }),
      asks && button(t('action.letGo'), act(() => app.letGo([id])), { kind: 'soft' }),
      el('div', { class: 'actions surface' },
        item.ask === 'replaced' && button(t('action.dateForNew'), () => { close(); context.addFiles([item.path]); }, { iconName: 'calendar' }),
        !info.lost && button(t('detail.change'), () => { changing = true; node.refresh(); }, { iconName: 'calendar' }),
        item.ask !== 'missing' && button(t('action.reveal'), () => app.reveal(id), { iconName: 'folder' }),
        button(t(info.lost ? 'action.forget' : 'action.takeOff'), act(() => app.remove([id])), { iconName: 'close' })),
    ];
  }, { onclose: () => context.closed(node) });
  context.opened(node);
}

// ---- reminders inside the window ------------------------------------------------

export function openReminder(context) {
  const ids = [...context.state.remind];
  if (!ids.length) return;
  let drawn = '';
  const node = sheet(context.t('remind.title', { count: ids.length }), (close) => {
    const { state, t } = context;
    const items = state.items.filter((i) => ids.includes(i.id));
    if (!items.length) return null;
    const key = JSON.stringify(items.map((i) => [i.id, i.name, i.ask]));
    if (key === drawn) return false;
    drawn = key;
    const now = Date.now();
    const line = (item) => {
      const at = removalAt({ ...item, reminder: { shownAt: now } }, now, state.limits);
      const info = describe(item, context);
      const mark = ring(36);
      mark.set(info.level, info.mood);
      mark.append(icon(kindOf(item.name), 17));
      const parts = [mark, el('span', { class: 'row-text' },
        el('span', { class: 'name', title: item.name }, item.name),
        el('span', { class: 'meta' }, whenInWords(at, now, state.settings.language, t)),
        item.ask && el('span', { class: 'meta issue' }, t(`ask.${item.ask}`)))];
      if (info.lost || !lookOf(item.name)) return el('li', { class: 'row small' }, parts);
      return el('li', {}, el('button', { type: 'button', class: 'row small', title: t('look.open'), onclick: () => app.openLook(item.id) }, parts, icon('eye', 20)));
    };
    return [
      el('h2', { class: 'sheet-title' }, t('remind.title', { count: items.length })),
      el('p', { class: 'sheet-text' }, t('remind.body', { count: items.length })),
      el('ul', { class: 'surface scroll', tabindex: 0 }, items.map(line)),
      button(t('action.keep7'), async () => { await app.extend(ids); close(); }, { kind: 'primary' }),
      button(t(items.length === 1 ? 'action.letGo' : 'action.letGoMany'), async () => {
        await app.seen(ids);
        await app.letGo(ids);
        close();
      }, { kind: 'soft' }),
    ];
  }, { onclose: () => { app.seen(ids); context.closed(node); } });
  context.opened(node);
}

// ---- adding files ---------------------------------------------------------------

/** Reasons why some files cannot get a date, or null. */
export function refusals(results, t) {
  const bad = results.filter((r) => !r.ok);
  if (!bad.length) return null;
  return el('div', { class: 'refused', role: 'status' },
    el('strong', {}, bad.length === 1 ? bad[0].name : t('pick.refused', { count: bad.length })),
    [...new Set(bad.map((r) => r.reason))].map((reason) => el('p', {}, t(`reason.${reason}`))));
}

export function pickTitle(results, t) {
  const good = results.filter((r) => r.ok);
  return good.length > 1 ? t('pick.title.many', { count: good.length }) : t('pick.title.one');
}

export async function openTermSheet(paths, context) {
  const results = await app.examine(paths);
  const good = results.filter((r) => r.ok).map((r) => r.path);
  const { t, state } = context;
  const chooser = good.length > 0 && termChooser({
    language: state.settings.language, t,
    onchoose: async (term, date) => { await app.add({ paths: good, term, date }); node.close(); },
  });
  const node = sheet(pickTitle(results, t), (close) => [
    good.length > 0 && el('h2', { class: 'sheet-title' }, pickTitle(results, t)),
    good.length === 1 && el('p', { class: 'sheet-text one-line' }, results.find((r) => r.ok).name),
    refusals(results, t),
    chooser || button(t('ok'), close, { kind: 'primary' }),
  ].filter(Boolean), { onclose: () => context.closed(node) });
  if (chooser) chooser.start();
  // The content of this sheet does not depend on the list, so it stays as it is when the list changes.
  node.refresh = () => {};
  context.opened(node);
}

