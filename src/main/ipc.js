// Every call from the interface passes here. The sender and the shape of the data are checked first.
import path from 'node:path';
import { ipcMain } from 'electron';
import { TERMS } from '../core/expiry.js';
import { LANGUAGES } from '../core/i18n.js';
import { ORIGIN } from './protocol.js';
import { validShortcut } from './shortcut.js';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
const isIds = (v) => Array.isArray(v) && v.length <= 10_000 && v.every(isId);
const isPath = (v) => typeof v === 'string' && v.length < 32_768 && !v.includes('\0') && path.win32.isAbsolute(v);
const isPaths = (v) => Array.isArray(v) && v.length > 0 && v.length <= 10_000 && v.every(isPath);
const isDate = (v) => v === undefined || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
const isTerm = (v) => TERMS.includes(v);
const isDays = (v) => Number.isInteger(v) && v >= 1 && v <= 365;
const isFlag = (v) => typeof v === 'boolean';
const nothing = (v) => v === undefined || v === null;

const SETTINGS = {
  language: (v) => v in LANGUAGES,
  background: isFlag,
  theme: (v) => ['system', 'light', 'dark'].includes(v),
  remindDays: (v) => [1, 2, 3].includes(v),
  shortcut: (v) => v === null || validShortcut(v),
  contextMenu: isFlag,
};

const only = (value, shape) => isObject(value)
  && Object.entries(value).every(([key, v]) => Object.hasOwn(shape, key) && shape[key](v));
const all = (value, shape) => only(value, shape) && Object.keys(shape).every((key) => shape[key](value[key]));

export const CHECKS = {
  state: nothing,
  'choose-files': nothing,
  examine: isPaths,
  add: (v) => all(v, { paths: isPaths, term: isTerm, date: isDate }),
  'set-term': (v) => all(v, { id: isId, term: isTerm, date: isDate }),
  extend: isIds,
  'let-go': isIds,
  remove: isIds,
  seen: isIds,
  reveal: isId,
  preview: isId,
  look: isId,
  'open-look': isId,
  'confirm-hold': (v) => ['batch', 'clock', 'restored', 'damaged'].includes(v),
  'open-bin': nothing,
  'open-author': nothing,
  'clear-history': nothing,
  'add-rule': (v) => all(v, { days: isDays }),
  'change-rule': (v) => all(v, { id: isId, enabled: (e) => e === undefined || isFlag(e), days: (d) => d === undefined || isDays(d) }),
  'remove-rule': isId,
  settings: (v) => only(v, SETTINGS) && Object.keys(v).length > 0,
  welcome: (v) => all(v, { background: isFlag }),
  'picker-files': nothing,
  'close-picker': nothing,
  'resize-picker': (v) => Number.isInteger(v) && v >= 120 && v <= 900,
};

export function serve(handlers) {
  for (const [channel, check] of Object.entries(CHECKS)) {
    if (!handlers[channel]) throw new Error(`no handler for ${channel}`);
    ipcMain.handle(channel, (event, payload) => {
      if (!event.senderFrame?.url.startsWith(`${ORIGIN}/ui/`)) throw new Error('unknown sender');
      if (!check(payload)) throw new Error(`bad data for ${channel}`);
      return handlers[channel](payload, event);
    });
  }
}
