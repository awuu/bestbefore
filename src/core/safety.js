// The ten safety rules. When anything is unknown, the answer is always "leave the file alone".
// Numbers in comments match the rule list in the README.
import { gapFor, LIMITS } from './expiry.js';
import { isInside, inRecycleBin, sameContent, sameIdentity } from './identity.js';

const ok = Object.freeze({ ok: true });
const no = (reason) => ({ ok: false, reason });

/** Rule 4: places whose files are never touched. */
export function blockedPlaces(env) {
  return [env.windows, ...(env.programFiles ?? []), env.programData, ...(env.appData ?? []), ...(env.app ?? [])]
    .filter(Boolean);
}

export function isBlocked(realPath, places) {
  if (inRecycleBin(realPath)) return true;
  if (/^[a-z]:\\(system volume information|recovery|\$winreagent|windows\.old)(\\|$)/i.test(realPath)) return true;
  return places.some((place) => isInside(realPath, place));
}

/** Rule 3: local disks only. Anything the system cannot describe counts as not local. */
export function checkVolume(volume) {
  if (!volume || volume.kind === 'unknown') return no('disk-unknown');
  if (volume.kind === 'network') return no('network');
  if (volume.kind !== 'local') return no('removable');
  if (!['NTFS', 'ReFS'].includes(volume.fileSystem)) return no('disk-format');
  return ok;
}

/** Rules 3 and 4 for one file, both when it is added and again right before it goes. */
export function checkPlace(info, places) {
  if (!info || info.error) return no('unreadable');
  if (!info.isFile) return no('not-a-file');
  if (info.isLink) return no('link');
  const volume = checkVolume(info.volume);
  if (!volume.ok) return volume;
  if (isBlocked(info.realPath, places)) return no('blocked');
  if (info.system) return no('system');
  if (info.shortcutTarget && isBlocked(info.shortcutTarget, places)) return no('blocked');
  if (info.shortcutTarget === null) return no('shortcut-unknown');
  if (info.cloudOnly) return no('cloud');
  return ok;
}

/** Rules 1 and 2: the Recycle Bin has to be on, known, and big enough to keep the file. */
export function checkBin(bin, size) {
  if (!bin || !bin.known) return no('bin-unknown');
  if (!bin.enabled) return no('bin-off');
  if (size >= bin.capacity) return no('bin-too-small');
  if (bin.used + size > bin.capacity) return no('bin-full');
  return ok;
}

/** Rule 7: a reminder was really shown, and enough time has passed since then. */
export function reminderDone(item, now, limits = LIMITS) {
  if (!item.reminder) return false;
  const { shownAt } = item.reminder;
  return shownAt <= now && now - shownAt >= gapFor(item, limits);
}

/** Everything that can be decided without touching the disk. */
export function mayGoNow(item, now, state, limits = LIMITS) {
  if (state.holds.length > 0) return no('hold');                 // rules 8 and 9, restored data
  if (!(item.expiresAt <= now)) return no('not-yet');
  if (item.ask) return no(item.ask);                              // rules 5 and 6
  if (!reminderDone(item, now, limits)) return no('no-reminder'); // rule 7
  if (item.retryAt > now) return no('retry-later');               // rule 10
  return ok;
}

/** The last look at the real file, immediately before it is moved. */
export function mayTrash(item, info, bin, places) {
  if (!info || info.error) return no('unreadable');
  if (!sameIdentity(item, info)) return no('replaced');  // rule 5
  if (!sameContent(item, info)) return no('changed');    // rule 6
  const place = checkPlace(info, places);                // rules 3 and 4
  if (!place.ok) return place;
  const room = checkBin(bin, info.size);                 // rules 1 and 2
  if (!room.ok) return room;
  if (info.inUse) return no('in-use');                   // rule 10
  return ok;
}

/** Rule 8: too many overdue files after a break need one confirmation. */
export function needsBatchConfirm(items, now, afterBreak, limits = LIMITS) {
  if (!afterBreak) return false;
  const waiting = items.filter((i) => i.expiresAt <= now && !i.batchOk && i.ask !== 'missing' && i.ask !== 'replaced');
  return waiting.length > limits.batchSize;
}

/**
 * Rule 9: the wall clock moved forward by more than a day, but the computer's uptime did not.
 * A different boot means the machine was off, so the gap says nothing about the clock.
 */
export function clockJumped(previous, current, limits = LIMITS) {
  if (!previous || previous.bootId !== current.bootId || current.uptime < previous.uptime) return false;
  const wall = current.now - previous.now;
  const real = current.uptime - previous.uptime;
  return wall - real > limits.clockJump;
}
