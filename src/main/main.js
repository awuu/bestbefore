import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { watch } from 'node:fs';
import * as fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, globalShortcut, Notification, powerMonitor, shell } from 'electron';
import { Engine } from '../core/engine.js';
import { createTranslator, LANGUAGES, matchLanguage } from '../core/i18n.js';
import { blockedPlaces } from '../core/safety.js';
import { Store } from '../core/store.js';
import * as config from './config.js';
import { disk, placesFrom } from './disk.js';
import { notificationsAllowed, setAutostart, setContextMenu } from './integration.js';
import { serve } from './ipc.js';
import { describeLook, serveFile, smallPreview } from './look.js';
import { Reminders } from './notify.js';
import { declareProtocol, serveInterface } from './protocol.js';
import { applyShortcut } from './shortcut.js';
import { hideTray, showTray } from './tray.js';
import * as win32 from './win32.js';
import * as windows from './windows.js';

if (config.DATA_FOLDER) app.setPath('userData', config.DATA_FOLDER);
if (config.HOME_FOLDER) {
  for (const name of ['downloads', 'desktop', 'documents', 'pictures', 'music', 'videos']) {
    app.setPath(name, path.join(config.HOME_FOLDER, name[0].toUpperCase() + name.slice(1)));
  }
}
app.setAppUserModelId(config.APP_ID);
app.setToastActivatorCLSID(config.TOAST_CLSID);
declareProtocol();

/** Files handed over by Explorer, which starts one process for each selected file. */
function filesFrom(argv) {
  const start = argv.indexOf('--add');
  return start === -1 ? [] : argv.slice(start + 1).filter((a) => !a.startsWith('--') && path.win32.isAbsolute(a));
}

const launch = { add: filesFrom(process.argv), background: process.argv.includes('--background') };

if (app.requestSingleInstanceLock(launch)) start();
else app.exit(0);

function start() {
  const store = new Store(fsp, app.getPath('userData'));
  const engine = new Engine({
    store,
    disk,
    clock: { now: Date.now, uptime: () => os.uptime() * 1000, bootId: win32.bootId },
    places: [],
    newId: randomUUID,
    limits: config.limits,
  });
  const settings = () => store.state.settings;
  const itemWith = (id) => store.state.items.find((i) => i.id === id);

  let texts = {};
  let t = (key) => key;
  let shortcut = { wanted: null, active: null };
  let picked = [];
  let pickTimer = null;
  let checkTimer = null;
  let soonTimer = null;
  const watchers = new Map();
  let quitting = false;

  // ---- state for the interface ----------------------------------------------

  const folders = () => Object.fromEntries(['downloads', 'desktop', 'documents', 'pictures', 'music', 'videos']
    .map((name) => [app.getPath(name).toLowerCase(), name]));

  function view() {
    const { items, rules, history, meta } = store.state;
    return {
      items: items.map(({ dev, ino, seen, ...rest }) => rest),
      rules: rules.map(({ id, path: folder, days, enabled }) => ({ id, path: folder, days, enabled })),
      history,
      settings: settings(),
      holds: meta.holds,
      remind: engine.toRemind().map((i) => i.id),
      folders: folders(),
      texts,
      limits: config.limits,
      shortcut,
      notifications: Notification.isSupported() && notificationsAllowed(config.APP_ID),
      portable: Boolean(config.PORTABLE_FILE),
      version: app.getVersion(),
      author: { name: config.AUTHOR, link: Boolean(config.AUTHOR_URL) },
      systemLanguage: matchLanguage(app.getPreferredSystemLanguages()),
    };
  }
  const push = () => windows.send('changed', view());

  // ---- checking ---------------------------------------------------------------

  const reminders = new Reminders({
    extend: (ids) => act(() => engine.extend(ids)),
    letGo: (ids) => act(() => engine.letGo(ids)),
    open: (target) => windows.showMain(target),
    shown: (ids) => act(() => engine.markReminded(ids)),
  });

  async function check() {
    if (!settings().language) return;
    try {
      const { remind, unsettled } = await engine.check();
      if (remind.length) remindAbout(remind);
      if (unsettled) checkSoon(60_000);
    } catch (error) {
      // Nothing is moved when a check fails. The next one starts from the beginning.
      console.error('check failed:', error.message);
    }
    push();
  }

  function remindAbout(items) {
    const canNotify = settings().background && !config.NO_SYSTEM && !windows.mainIsWatched()
      && notificationsAllowed(config.APP_ID) && win32.userIsAvailable();
    if (canNotify) reminders.show(items, { t, language: settings().language, now: Date.now(), limits: config.limits });
  }

  function checkSoon(delay) {
    clearTimeout(soonTimer);
    soonTimer = setTimeout(check, delay);
  }

  async function act(work) {
    const result = await work();
    const waiting = new Set([...engine.toRemind(), ...store.state.items.filter((i) => i.reminder)].map((i) => i.id));
    reminders.withdraw((id) => waiting.has(id));
    push();
    return result;
  }

  function watchFolders() {
    const wanted = new Set(store.state.rules.filter((r) => r.enabled).map((r) => r.path));
    for (const [folder, watcher] of watchers) {
      if (!wanted.has(folder)) {
        watcher.close();
        watchers.delete(folder);
      }
    }
    for (const folder of wanted) {
      if (watchers.has(folder)) continue;
      try {
        const watcher = watch(folder, () => checkSoon(3000));
        watcher.on('error', () => { watcher.close(); watchers.delete(folder); });
        watchers.set(folder, watcher);
      } catch { /* a missing folder is looked at again with every check */ }
    }
  }

  // ---- settings ---------------------------------------------------------------

  // All languages are read at the start. A change is then one step, so the window never gets
  // the name of the new language together with the texts of the old one.
  const locales = {};
  async function loadLocales() {
    await Promise.all(Object.keys(LANGUAGES).map(async (code) => {
      locales[code] = JSON.parse(await fsp.readFile(path.join(config.ROOT, 'locales', `${code}.json`), 'utf8'));
    }));
  }

  function useLanguage() {
    const language = settings().language ?? matchLanguage(app.getPreferredSystemLanguages());
    texts = locales[language];
    t = createTranslator(language, texts);
  }

  function applySystem({ registry = false } = {}) {
    const { background, contextMenu, language } = settings();
    shortcut = applyShortcut(settings().shortcut, background === true, windows.toggleMain);
    if (background && !config.NO_SYSTEM) showTray({ t, open: () => windows.showMain(), quit: () => app.quit() });
    else hideTray();
    if (language && registry) {
      setAutostart(background === true);
      setContextMenu(contextMenu === true, t('menu.setDate'));
    }
  }

  async function changeSettings(change) {
    Object.assign(settings(), change);
    if ('language' in change) useLanguage();
    await store.save();
    if ('theme' in change) windows.applyTheme(change.theme);
    if (['language', 'background', 'contextMenu', 'shortcut'].some((key) => key in change)) applySystem({ registry: true });
    push();
  }

  /** The installer asked for the language already and left the answer next to the app. */
  async function languageFromInstaller() {
    if (settings().language || !app.isPackaged || config.PORTABLE_FILE) return;
    try {
      const code = (await fsp.readFile(path.join(process.resourcesPath, 'language.txt'), 'utf8')).trim();
      if (code in LANGUAGES) {
        settings().language = code;
        await store.save();
      }
    } catch { /* no answer: the app asks itself */ }
  }

  // ---- files from Explorer ------------------------------------------------------

  function pick(files) {
    if (files.length === 0) return;
    picked = [...new Set([...picked, ...files])];
    // Twenty selected files arrive as twenty processes. They are collected into one window.
    clearTimeout(pickTimer);
    pickTimer = setTimeout(() => {
      if (!welcomed()) windows.showMain();
      else if (windows.pickerWindow()) push();
      else windows.showPicker();
    }, config.PORTABLE_FILE ? 2500 : 500);
  }

  const welcomed = () => settings().language !== null && settings().background !== null;

  serve({
    state: view,
    'choose-files': async (payload, event) => {
      const parent = windows.mainWindow();
      if (event.sender !== parent?.webContents) return [];
      const { filePaths } = await dialog.showOpenDialog(parent, { properties: ['openFile', 'multiSelections', 'dontAddToRecent'] });
      return filePaths;
    },
    examine: (paths) => engine.examine(paths),
    add: async ({ paths, term, date }) => {
      const results = await act(() => engine.add(paths, term, date));
      checkSoon(1000);
      return results;
    },
    'set-term': ({ id, term, date }) => act(() => engine.setTerm(id, term, date)),
    extend: (ids) => act(() => engine.extend(ids)),
    'let-go': (ids) => act(() => engine.letGo(ids)).then(() => checkSoon(1500)),
    remove: (ids) => act(() => engine.remove(ids)),
    seen: (ids) => (windows.mainIsWatched() || config.NO_SYSTEM ? act(() => engine.markReminded(ids)) : undefined),
    reveal: (id) => {
      const item = itemWith(id);
      if (item) shell.showItemInFolder(item.path);
    },
    preview: (id) => smallPreview(itemWith(id)),
    look: (id) => describeLook(itemWith(id), settings().language),
    'open-look': (id) => { if (itemWith(id)) windows.showLook(id); },
    'confirm-hold': (reason) => act(() => engine.confirmHold(reason)).then(() => checkSoon(500)),
    'open-bin': () => { execFile('explorer.exe', ['shell:RecycleBinFolder']); },
    // The address is fixed in the code, so the interface cannot ask for any other page.
    'open-author': () => (config.AUTHOR_URL ? shell.openExternal(config.AUTHOR_URL) : undefined),
    'clear-history': () => act(() => engine.clearHistory()),
    'add-rule': async ({ days }, event) => {
      const parent = windows.mainWindow();
      if (event.sender !== parent?.webContents) return null;
      const { filePaths } = await dialog.showOpenDialog(parent, { properties: ['openDirectory', 'dontAddToRecent'] });
      if (!filePaths[0]) return null;
      const result = await act(() => engine.addRule(filePaths[0], days));
      watchFolders();
      return result;
    },
    'change-rule': async ({ id, ...change }) => {
      const result = await act(() => engine.changeRule(id, change));
      watchFolders();
      return result;
    },
    'remove-rule': async (id) => {
      await act(() => engine.removeRule(id));
      watchFolders();
    },
    settings: changeSettings,
    welcome: async ({ background }) => {
      // The installed app adds the right-click entry. The portable file leaves Windows as it was.
      await changeSettings({ background, contextMenu: settings().contextMenu ?? !config.PORTABLE_FILE });
      if (picked.length) windows.showPicker();
    },
    'picker-files': () => picked,
    'close-picker': () => {
      picked = [];
      windows.pickerWindow()?.close();
    },
    'resize-picker': (height) => windows.resizePicker(height),
  });

  app.on('second-instance', (event, argv, folder, other) => {
    if (other?.add?.length) pick(other.add.filter((f) => typeof f === 'string' && path.win32.isAbsolute(f)));
    else if (!other?.background) windows.showMain();
  });
  app.on('window-all-closed', () => {
    picked = [];
    if (!settings().background) app.quit();
  });
  app.on('web-contents-created', (event, contents) => {
    contents.on('render-process-gone', () => BrowserWindow.fromWebContents(contents)?.destroy());
  });

  app.whenReady().then(async () => {
    serveInterface((id, request) => serveFile(itemWith(id), request));
    engine.places = blockedPlaces(placesFrom());
    try {
      await store.load();
    } catch {
      dialog.showErrorBox('BestBefore', `Cannot read ${store.file}`);
      app.quit();
      return;
    }
    await languageFromInstaller();
    await loadLocales();
    useLanguage();
    windows.applyTheme(settings().theme);
    windows.watchTheme();
    applySystem({ registry: true });
    watchFolders();
    if (!config.NO_SYSTEM) reminders.listen();

    if (launch.add.length) pick(launch.add);
    else if (!launch.background || !settings().background) windows.showMain();

    powerMonitor.on('resume', () => checkSoon(5000));
    powerMonitor.on('unlock-screen', () => checkSoon(5000));
    checkTimer = setInterval(check, config.CHECK_EVERY);
    checkSoon(launch.background ? 20_000 : 300);
  });

  // Quitting waits until the current check or save is finished, then ends the process.
  app.on('before-quit', async (event) => {
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    clearInterval(checkTimer);
    clearTimeout(soonTimer);
    for (const watcher of watchers.values()) watcher.close();
    globalShortcut.unregisterAll();
    reminders.withdraw(() => false);
    hideTray();
    await engine.idle();
    await store.idle();
    app.exit(0);
  });
}
