import { createTranslator } from '../core/i18n.js';
import { el, iconButton, ring, segments } from './dom.js';
import { icon } from './icons.js';
import { filesView, openFile, openReminder, openTermSheet } from './files.js';
import { foldersView } from './folders.js';
import { historyView } from './history.js';
import { lookView } from './look.js';
import { pickerView } from './picker.js';
import { settingsView } from './settings.js';
import { welcomeView } from './welcome.js';

// The picker and the quick look are windows of their own. Without a name it is the main window.
const special = new URLSearchParams(location.search).get('view');
const sheets = new Set();

const context = {
  state: null,
  t: null,
  opened: (node) => sheets.add(node),
  closed: (node) => { sheets.delete(node); setTimeout(remind, 300); },
  addFiles: (paths) => { if (paths.length) openTermSheet(paths, context); },
  chooseFiles: async () => context.addFiles(await app.chooseFiles()),
};

let root = null;

function shell() {
  const views = { files: filesView(context), folders: foldersView(context), history: historyView(context), settings: settingsView(context) };
  const title = el('h1', { tabindex: -1 });
  const actions = el('div', { class: 'head-actions' });
  const page = el('main', { class: 'page' });
  const foot = el('nav', { class: 'tabs' });
  const node = el('div', { class: 'shell' }, el('header', { class: 'head' }, title, actions), page, foot);
  let current = 'files';
  let language = null;

  function drawFrame() {
    const { t } = context;
    language = context.state.settings.language;
    const inSettings = current === 'settings';
    title.textContent = t(inSettings ? 'settings.label' : `tab.${current}`);
    actions.replaceChildren(...(inSettings
      ? [iconButton('close', t('close'), () => node.go('files'))]
      : [iconButton('gear', t('settings.label'), () => node.go('settings')),
        current === 'files' && iconButton('plus', t('add.label'), context.chooseFiles, { class: 'icon-button strong' })].filter(Boolean)));
    foot.hidden = inSettings;
    if (foot.dataset.language !== language) {
      foot.dataset.language = language;
      foot.replaceChildren(segments({
        label: 'BestBefore', role: 'tablist', value: current, onchange: (tab) => node.go(tab),
        options: ['files', 'folders', 'history'].map((tab) => [tab, t(`tab.${tab}`)]),
      }));
    }
  }

  node.go = (view) => {
    if (view === current) return;
    current = view;
    if (view !== 'settings') foot.firstElementChild?.set(view);
    page.replaceChildren(views[view]);
    page.scrollTop = 0;
    drawFrame();
    views[view].update();
  };
  node.update = () => {
    if (language !== context.state.settings.language) drawFrame();
    views[current].update();
  };
  page.append(views.files);
  return node;
}

function dropZone() {
  const mark = ring(132);
  mark.set(1, 'fresh');
  mark.append(icon('plus', 40));
  const cover = el('div', { class: 'drop', hidden: true }, el('div', {}, mark, el('strong')));
  let depth = 0;
  const hide = () => { depth = 0; cover.hidden = true; };
  const usable = (event) => event.dataTransfer?.types.includes('Files') && root?.classList.contains('shell') && !document.querySelector('dialog[open]');
  addEventListener('dragenter', (event) => {
    if (!usable(event)) return;
    depth += 1;
    cover.querySelector('strong').textContent = context.t('drop.title');
    cover.hidden = false;
  });
  addEventListener('dragleave', () => { depth -= 1; if (depth <= 0) hide(); });
  addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = usable(event) ? 'link' : 'none';
  });
  addEventListener('drop', (event) => {
    event.preventDefault();
    const accepted = usable(event);
    hide();
    if (accepted) context.addFiles([...event.dataTransfer.files].map((f) => app.pathOf(f)).filter(Boolean));
  });
  return cover;
}

/** The reminder inside the window. It counts only when somebody is looking. */
function remind() {
  if (special || sheets.size || !root?.classList.contains('shell')) return;
  if (document.visibilityState === 'visible' && document.hasFocus() && context.state.remind.length) openReminder(context);
}

function update(state) {
  context.state = state;
  context.t = createTranslator(state.settings.language ?? state.systemLanguage, state.texts);
  document.documentElement.lang = state.settings.language ?? state.systemLanguage;
  const ready = state.settings.language && state.settings.background !== null;
  const wanted = special ? special : ready ? 'shell' : 'welcome';
  if (!root?.classList.contains(wanted)) {
    root?.remove();
    root = { picker: pickerView, look: lookView, shell, welcome: welcomeView }[wanted](context);
    document.body.append(root);
  }
  root.update();
  for (const node of sheets) node.refresh();
  remind();
}

app.onChange(update);
app.onOpen((target) => {
  if (target.view) root?.go?.(target.view);
  if (target.item) openFile(target.item, context);
});
addEventListener('focus', remind);
document.body.append(el('div', { class: 'title-bar' }), dropZone());
update(await app.state());
setInterval(() => { if (document.visibilityState === 'visible') root.update(); }, 30_000);
