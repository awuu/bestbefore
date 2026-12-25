// Folder rules: "every new file in this folder gets N days".
// "New" means that neither its ID nor its name was there before. Many editors save by replacing
// the file, so an old document would otherwise look new after every save.
import { HOUR, MINUTE } from './expiry.js';

const PARTIAL = /(\.(crdownload|part|partial|download|tmp|temp|opdownload|!ut|aria2)$)|^~\$|^\.~lock/i;
const SHORTCUT = /\.(lnk|url|website|appref-ms)$/i;
const SETTLE = MINUTE;
const FORGET_NAME = HOUR;

const key = (entry) => `${entry.dev}:${entry.ino}`;
const nameKey = (entry) => entry.name.toLowerCase();

export function createRule({ id, path, days, now, entries }) {
  return { id, path, days, enabled: true, enabledAt: now, known: snapshot(entries) };
}

export function snapshot(entries) {
  return {
    ids: Object.fromEntries(entries.map((e) => [key(e), 1])),
    names: Object.fromEntries(entries.map((e) => [nameKey(e), 0])),
  };
}

export function isIgnoredName(name) {
  return PARTIAL.test(name) || SHORTCUT.test(name) || /^(desktop\.ini|thumbs\.db)$/i.test(name);
}

/** A download still being written, or an empty placeholder, is left for the next scan. */
export function isSettled(entry, now) {
  return entry.size > 0 && Math.abs(now - entry.mtimeMs) >= SETTLE;
}

/** Returns files to add, the updated memory of the folder, and whether something is still being written. */
export function scan(rule, entries, now) {
  const ids = {};
  const names = { ...rule.known.names };
  const fresh = [];
  let unsettled = false;

  for (const entry of entries) {
    if (PARTIAL.test(entry.name)) continue;
    const seen = key(entry) in rule.known.ids || nameKey(entry) in rule.known.names;
    if (!seen && !isIgnoredName(entry.name)) {
      if (!isSettled(entry, now)) {
        unsettled = true;
        continue;
      }
      fresh.push(entry);
    }
    ids[key(entry)] = 1;
    names[nameKey(entry)] = 0;
  }

  const present = new Set(entries.map(nameKey));
  for (const name of Object.keys(names)) {
    if (present.has(name)) continue;
    if (!names[name]) names[name] = now;
    else if (now - names[name] > FORGET_NAME) delete names[name];
  }
  return { fresh, known: { ids, names }, unsettled };
}
