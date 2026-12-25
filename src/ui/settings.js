import { LANGUAGES } from '../core/i18n.js';
import { button, el, segments, toggle } from './dom.js';

const KEY_NAMES = { Super: 'Win', Control: 'Ctrl' };
export const readable = (shortcut) => shortcut.split('+').map((k) => KEY_NAMES[k] ?? k).join(' + ');

function shortcutButton(context) {
  const { state, t } = context;
  const show = state.shortcut.active ?? state.shortcut.wanted ?? '';
  const node = el('button', { type: 'button', class: 'keys', disabled: !state.settings.background }, readable(show));
  let recording = false;
  const stop = () => { recording = false; node.classList.remove('recording'); node.textContent = readable(show); };
  node.addEventListener('click', () => {
    recording = true;
    node.classList.add('recording');
    node.textContent = t('settings.shortcut.record');
  });
  node.addEventListener('blur', () => recording && stop());
  node.addEventListener('keydown', async (event) => {
    if (!recording) return;
    event.preventDefault();
    if (event.key === 'Escape') { stop(); return; }
    const key = /^Key([A-Z])$/.exec(event.code)?.[1] ?? /^Digit(\d)$/.exec(event.code)?.[1] ?? /^F\d+$/.exec(event.code)?.[0];
    const modifiers = [event.metaKey && 'Super', event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean);
    if (!key || modifiers.length < 2) return;
    recording = false;
    await app.settings({ shortcut: [...modifiers, key].join('+') });
  });
  return node;
}

export function settingsView(context) {
  const node = el('div', { class: 'view settings' });
  let drawn = '';

  const row = (title, hint, control) => el('div', { class: 'setting' },
    el('div', { class: 'setting-text' }, el('strong', {}, title), hint && el('p', {}, hint)), control);
  const block = (title, control, hint) => el('div', { class: 'setting tall' },
    el('div', { class: 'setting-text' }, el('strong', {}, title), hint && el('p', {}, hint)), control);

  node.update = () => {
    const { state, t } = context;
    const { settings, shortcut } = state;
    const key = JSON.stringify([settings, shortcut, state.notifications]);
    if (key === drawn) return;
    drawn = key;
    const focused = node.contains(document.activeElement) ? document.activeElement.dataset.value ?? document.activeElement.ariaLabel : null;
    const taken = settings.background && shortcut.active !== shortcut.wanted;
    const keys = { wanted: readable(shortcut.wanted ?? ''), active: readable(shortcut.active ?? '') };
    let shortcutHint = t('settings.shortcut.hint');
    if (!settings.background) shortcutHint = t('settings.shortcut.off');
    else if (taken) shortcutHint = shortcut.active ? t('settings.shortcut.spare', keys) : t('settings.shortcut.none', keys);

    node.replaceChildren(
      el('section', { class: 'surface' },
        block(t('settings.language'), segments({
          label: t('settings.language'), value: settings.language, columns: 2, options: Object.entries(LANGUAGES),
          onchange: (language) => app.settings({ language }),
        })),
        block(t('settings.theme'), segments({
          label: t('settings.theme'), value: settings.theme, options: ['system', 'light', 'dark'].map((v) => [v, t(`theme.${v}`)]),
          onchange: (theme) => app.settings({ theme }),
        }))),
      el('section', { class: 'surface' },
        row(t('settings.background'), t(settings.background ? 'settings.background.on' : 'settings.background.off'),
          toggle({ label: t('settings.background'), value: settings.background, onchange: (background) => app.settings({ background }) })),
        row(t('settings.shortcut'), shortcutHint, shortcutButton(context)),
        settings.shortcut && button(t('settings.shortcut.reset'), () => app.settings({ shortcut: null }), { kind: 'quiet' })),
      el('section', { class: 'surface' },
        block(t('settings.remind'), segments({
          label: t('settings.remind'), value: settings.remindDays, options: [1, 2, 3].map((d) => [d, t('folders.days', { count: d })]),
          onchange: (remindDays) => app.settings({ remindDays }),
        }), t('settings.remind.hint')),
        !state.notifications && el('p', { class: 'setting issue' }, t('settings.notifications.off')),
        row(t('settings.menu'), t('settings.menu.hint'),
          toggle({ label: t('settings.menu'), value: settings.contextMenu === true, onchange: (contextMenu) => app.settings({ contextMenu }) }))),
      el('footer', { class: 'about' },
        el('p', {}, t('settings.about', { version: state.version })),
        el('p', {}, t('settings.author', { name: state.author.name })),
        state.author.link && button(t('settings.github'), () => app.openAuthor(), { kind: 'link', iconName: 'outside' })));
    if (focused) [...node.querySelectorAll('button')].find((b) => b.dataset.value === focused || b.ariaLabel === focused)?.focus();
  };
  return node;
}
