import { shortDate } from '../core/format.js';
import { button, el } from './dom.js';
import { icon, kindOf } from './icons.js';
import { placeName } from './files.js';

export function historyView(context) {
  const node = el('div', { class: 'view' });
  let drawn = '';
  node.update = () => {
    const { state, t } = context;
    const { language } = state.settings;
    const key = JSON.stringify([state.history.length, state.history[0]?.id, language]);
    if (key === drawn) return;
    drawn = key;
    if (!state.history.length) {
      node.replaceChildren(el('div', { class: 'empty' }, el('span', { class: 'big-tile' }, icon('bin', 44)),
        el('h2', {}, t('history.empty.title')), el('p', {}, t('history.empty.body'))));
      return;
    }
    node.replaceChildren(
      button(t('history.openBin'), () => app.openBin(), { kind: 'soft', iconName: 'bin' }),
      el('ul', { class: 'surface' }, state.history.map((entry) => el('li', { class: 'row', title: `${entry.folder}\\${entry.name}` },
        el('span', { class: 'tile' }, icon(kindOf(entry.name), 20)),
        el('span', { class: 'row-text' }, el('span', { class: 'name' }, entry.name),
          el('span', { class: 'meta' }, t('row.meta', { place: placeName(entry.folder, context), when: shortDate(entry.at, language) })))))),
      button(t('history.clear'), () => app.clearHistory(), { kind: 'quiet' }));
  };
  return node;
}
