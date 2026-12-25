import { button, el, iconButton, segments, toggle } from './dom.js';
import { icon } from './icons.js';
import { placeName } from './files.js';

const DAYS = [3, 7, 30];

export function foldersView(context) {
  const node = el('div', { class: 'view' });
  let days = 7;
  let adding = false;
  let problem = null;
  let drawn = '';

  async function choose() {
    problem = null;
    const result = await app.addRule({ days });
    if (result?.ok) adding = false;
    else if (result) problem = result.reason;
    draw();
  }

  function form() {
    const { t } = context;
    return el('section', { class: 'notice surface' },
      el('h2', {}, t('folders.new')),
      segments({
        label: t('folders.new'), value: days, options: DAYS.map((d) => [d, t('folders.days', { count: d })]),
        onchange: (value) => { days = value; },
      }),
      el('p', {}, t('folders.note')),
      problem && el('p', { class: 'issue', role: 'alert' }, t(`reason.${problem}`)),
      button(t('folders.choose'), choose, { kind: 'primary' }));
  }

  function row(rule) {
    const { t } = context;
    const name = placeName(rule.path, context);
    const line = t('folders.days', { count: rule.days });
    return el('li', { class: 'rule' },
      el('div', { class: 'rule-head' },
        el('span', { class: 'tile' }, icon('folder', 22)),
        el('span', { class: 'row-text', title: rule.path }, el('span', { class: 'name' }, name),
          el('span', { class: 'meta' }, `${t(rule.enabled ? 'folders.on' : 'folders.off')}, ${line}`)),
        iconButton('close', t('folders.remove'), () => app.removeRule(rule.id)),
        toggle({ label: name, value: rule.enabled, onchange: (enabled) => app.changeRule({ id: rule.id, enabled }) })),
      segments({
        label: t('folders.new'), value: rule.days, options: DAYS.map((d) => [d, t('folders.days', { count: d })]),
        onchange: (value) => app.changeRule({ id: rule.id, days: value }),
      }));
  }

  function draw() {
    const { state, t } = context;
    drawn = JSON.stringify([state.rules, state.settings.language]);
    if (!state.rules.length && !adding) {
      node.replaceChildren(el('div', { class: 'empty' },
        el('span', { class: 'big-tile' }, icon('folder', 44)),
        el('h2', {}, t('folders.empty.title')), el('p', {}, t('folders.empty.body')),
        button(t('folders.add'), () => { adding = true; draw(); }, { kind: 'primary' })));
      return;
    }
    const buttons = [...node.querySelectorAll('button')];
    const focused = buttons.indexOf(document.activeElement);
    node.replaceChildren(
      ...(state.rules.length ? [el('ul', { class: 'surface' }, state.rules.map(row)), el('p', { class: 'hint' }, t('folders.note'))] : []),
      adding ? form() : button(t('folders.add'), () => { adding = true; draw(); }, { kind: 'soft', iconName: 'plus' }));
    // The same button keeps the keyboard focus, unless a folder or the form came or went.
    const now = node.querySelectorAll('button');
    if (focused >= 0 && now.length === buttons.length) now[focused].focus();
  }

  node.update = () => {
    // Redrawing under the user's finger would restart the switch, so only real changes are drawn.
    if (drawn !== JSON.stringify([context.state.rules, context.state.settings.language])) draw();
  };
  return node;
}
