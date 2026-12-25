// The global shortcut. When the wanted one is taken, the spare one is used and Settings say so.
import { globalShortcut } from 'electron';
import { NO_SYSTEM } from './config.js';

export const DEFAULT = 'Super+Alt+E';
export const SPARE = 'Control+Alt+Shift+E';

const KEY = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4]))$/;
const MODIFIERS = ['Super', 'Control', 'Alt', 'Shift'];

/** At least two modifiers, or Windows shortcuts such as Ctrl+C would stop working everywhere. */
export function validShortcut(value) {
  if (typeof value !== 'string') return false;
  const parts = value.split('+');
  const key = parts.pop();
  return KEY.test(key) && parts.length >= 2 && new Set(parts).size === parts.length
    && parts.every((p) => MODIFIERS.includes(p));
}

function register(accelerator, action) {
  try {
    return globalShortcut.register(accelerator, action) && globalShortcut.isRegistered(accelerator);
  } catch {
    return false;
  }
}

/** Returns { wanted, active }, where active is null when even the spare one is taken. */
export function applyShortcut(custom, enabled, action) {
  const wanted = validShortcut(custom) ? custom : DEFAULT;
  globalShortcut.unregisterAll();
  if (!enabled || NO_SYSTEM) return { wanted, active: null };
  const active = [wanted, DEFAULT, SPARE].find((accelerator) => register(accelerator, action)) ?? null;
  return { wanted, active };
}
