// Fixed names, and the switches that only work when the app runs from source.
import path from 'node:path';
import { app } from 'electron';
import { LIMITS, MINUTE } from '../core/expiry.js';

export const APP_ID = 'io.github.bestbefore.desktop';
export const AUTHOR = 'Adrian Wolszczak';
/** The author's GitHub page. While it is null, Settings show the name without a link. */
export const AUTHOR_URL = null;
export const TOAST_CLSID = '{7E0B6B55-6C0F-4C0B-9A57-0C6B1C1E5D21}';
export const ROOT = path.join(import.meta.dirname, '..');
export const PORTABLE_FILE = process.env.PORTABLE_EXECUTABLE_FILE ?? null;

const env = app.isPackaged ? {} : process.env;

/** Lets a test choose its own data folder instead of the real one. */
export const DATA_FOLDER = env.BESTBEFORE_DATA ?? null;
/** Stands in for the user's home, so a test never sees the real Downloads or Desktop. */
export const HOME_FOLDER = env.BESTBEFORE_HOME ?? null;
/** Keeps a test away from the registry, autostart, the keyboard shortcut and the tray. */
export const NO_SYSTEM = env.BESTBEFORE_NO_SYSTEM === '1';
/** Keeps every window beyond the edge of the screen, so tests do not disturb whoever uses the computer. */
export const QUIET = env.BESTBEFORE_QUIET === '1';
/** Shortens the waiting periods so the whole path fits in a minute. The rules stay the same. */
export const FAST = env.BESTBEFORE_FAST === '1';

export const limits = FAST
  ? { ...LIMITS, reminderGap: 12_000, todayGap: 12_000, retryAfter: 5000 }
  : LIMITS;
export const CHECK_EVERY = FAST ? 1000 : 5 * MINUTE;
