// The main window, the small picker next to the cursor and the quick look.
import path from 'node:path';
import { BrowserWindow, nativeTheme, screen } from 'electron';
import { QUIET } from './config.js';
import { ORIGIN } from './protocol.js';

const COLORS = {
  light: { background: '#EEF3F8', symbols: '#17212B' },
  dark: { background: '#10161D', symbols: '#EDF2F7' },
};
const TITLE_BAR = 40;
const colors = () => COLORS[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];

const overlay = () => ({ color: colors().background, symbolColor: colors().symbols, height: TITLE_BAR });

let main = null;
let picker = null;
let look = null;

/** Brings a window to the front. During quiet tests it is drawn out of sight and never takes the keyboard. */
function present(window) {
  if (QUIET) {
    window.setPosition(-20_000, 0);
    window.showInactive();
    return;
  }
  window.show();
  window.focus();
}

function create({ plugins = false, ...options }) {
  const window = new BrowserWindow({
    show: false,
    backgroundColor: colors().background,
    autoHideMenuBar: true,
    skipTaskbar: QUIET,
    ...options,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins,
      webviewTag: false,
      spellcheck: false,
    },
  });
  window.removeMenu();
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  return window;
}

export function mainWindow() {
  return main;
}

/** Shows the main window, creating it when it was closed. `target` opens one file or one view. */
export function showMain(target) {
  if (main) {
    if (main.isMinimized()) main.restore();
    present(main);
    if (target) main.webContents.send('open', target);
    return main;
  }
  main = create({
    width: 420,
    height: 680,
    minWidth: 360,
    minHeight: 520,
    title: 'BestBefore',
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(),
  });
  main.once('ready-to-show', () => {
    if (!main) return;
    present(main);
    if (target) main?.webContents.send('open', target);
  });
  main.on('closed', () => {
    main = null;
    look?.close();
  });
  main.loadURL(`${ORIGIN}/ui/index.html`);
  return main;
}

export function toggleMain() {
  if (main?.isVisible() && main.isFocused()) main.close();
  else showMain();
}

/** True when somebody can really see the list, so a reminder inside the window counts as shown. */
export function mainIsWatched() {
  return Boolean(main?.isVisible() && !main.isMinimized() && main.isFocused());
}

const PICKER = { width: 348, height: 236 };

function besideCursor({ width, height }) {
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
  return {
    x: Math.round(clamp(cursor.x - 24, area.x + 8, area.x + area.width - width - 8)),
    y: Math.round(clamp(cursor.y - 24, area.y + 8, area.y + area.height - height - 8)),
    width,
    height,
  };
}

export function pickerWindow() {
  return picker;
}

export function showPicker() {
  if (picker) {
    present(picker);
    return picker;
  }
  picker = create({
    ...besideCursor(PICKER), frame: false, resizable: false, maximizable: false, minimizable: false,
    fullscreenable: false, alwaysOnTop: true, title: 'BestBefore',
  });
  picker.once('ready-to-show', () => { if (picker) present(picker); });
  picker.on('closed', () => { picker = null; });
  picker.loadURL(`${ORIGIN}/ui/index.html?view=picker`);
  return picker;
}

export function resizePicker(height) {
  if (!picker) return;
  const area = screen.getDisplayMatching(picker.getBounds()).workArea;
  const bounds = picker.getBounds();
  const y = Math.max(area.y + 8, Math.min(bounds.y, area.y + area.height - height - 8));
  picker.setBounds({ x: bounds.x, y, width: PICKER.width, height });
}

/** One file, large. The built-in PDF viewer is a plugin, so it is allowed in this window only. */
export function showLook(id) {
  look?.destroy();
  const area = (main ? screen.getDisplayMatching(main.getBounds()) : screen.getPrimaryDisplay()).workArea;
  const width = Math.min(960, Math.round(area.width * 0.86));
  const height = Math.min(760, Math.round(area.height * 0.86));
  const window = create({
    plugins: true, width, height, minWidth: 360, minHeight: 320,
    x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2),
    title: 'BestBefore', titleBarStyle: 'hidden', titleBarOverlay: overlay(),
  });
  look = window;
  window.webContents.on('before-input-event', (event, input) => {
    // Handled here, because the PDF viewer keeps the keyboard to itself.
    if (input.type === 'keyDown' && input.key === 'Escape' && !window.isDestroyed()) window.close();
  });
  window.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame && !event.url.startsWith('bb://file/') && !event.url.startsWith('chrome-extension://')) event.preventDefault();
  });
  window.once('ready-to-show', () => present(window));
  window.on('closed', () => { if (look === window) look = null; });
  window.loadURL(`${ORIGIN}/ui/index.html?view=look&id=${id}`);
}

export function applyTheme(theme) {
  nativeTheme.themeSource = theme;
}

export function watchTheme() {
  nativeTheme.on('updated', () => {
    for (const window of [main, picker, look]) window?.setBackgroundColor(colors().background);
    for (const window of [main, look]) window?.setTitleBarOverlay(overlay());
  });
}

export function send(channel, payload) {
  for (const window of [main, picker, look]) window?.webContents.send(channel, payload);
}
