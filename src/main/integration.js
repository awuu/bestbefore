// What the app leaves in Windows: the right-click entry and autostart. Both are the user's choice.
import { app } from 'electron';
import { NO_SYSTEM, PORTABLE_FILE } from './config.js';
import * as win32 from './win32.js';

const MENU = 'Software\\Classes\\*\\shell\\BestBefore';
const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_NAME = 'BestBefore';

/** The command that starts this copy of the app, also for the portable file and when run from source. */
function command(...args) {
  const program = PORTABLE_FILE ?? process.execPath;
  const parts = app.isPackaged ? [program] : [program, app.getAppPath()];
  return [...parts.map((p) => `"${p}"`), ...args].join(' ');
}

export function setContextMenu(enabled, label) {
  if (NO_SYSTEM) return;
  if (!enabled) {
    win32.deleteOwnKey(MENU);
    return;
  }
  win32.writeString(MENU, 'MUIVerb', label);
  win32.writeString(MENU, 'Icon', `"${PORTABLE_FILE ?? process.execPath}",0`);
  // Without this, Explorer hides the entry when more than 15 files are selected.
  win32.writeString(MENU, 'MultiSelectModel', 'Player');
  win32.writeString(`${MENU}\\command`, '', command('--add', '"%1"'));
}

/** Written only when it changes, so turning it off in Task Manager stays respected. */
export function setAutostart(enabled) {
  if (NO_SYSTEM) return;
  const wanted = command('--background');
  const current = win32.readValue(win32.HKCU, RUN, RUN_NAME);
  if (enabled && current !== wanted) win32.writeString(RUN, RUN_NAME, wanted);
  if (!enabled && current !== null) win32.deleteValue(RUN, RUN_NAME);
}

const TOASTS = 'Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications';
const TOAST_APPS = 'Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings';

export function notificationsAllowed(appId) {
  return win32.readValue(win32.HKCU, TOASTS, 'ToastEnabled') !== 0
    && win32.readValue(win32.HKCU, `${TOAST_APPS}\\${appId}`, 'Enabled') !== 0;
}
