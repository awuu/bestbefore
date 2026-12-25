// Terms, freshness and ordering. Pure functions: the current time is always passed in.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const TERM_DAYS = { '3d': 3, '7d': 7, '30d': 30 };
export const TERMS = ['today', '3d', '7d', '30d', 'custom'];

// All waiting periods in one place, so a development build can shorten them for a live demo
// without touching the rules that use them.
export const LIMITS = Object.freeze({
  reminderGap: DAY,
  todayGap: HOUR,
  retryAfter: HOUR,
  clockJump: DAY,
  breakAfter: HOUR,
  batchSize: 10,
});

function endOfDay(time) {
  const d = new Date(time);
  d.setHours(23, 59, 0, 0);
  return d.getTime();
}

// setDate keeps the local time of day across daylight saving changes; adding 24 h would not.
export function addDays(time, days) {
  const d = new Date(time);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function startOfDay(time) {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function daysBetween(from, to) {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY);
}

/**
 * Turns a choice into a moment. `date` is 'YYYY-MM-DD' and only used by 'custom'.
 * Choosing the current day by date is the same thing as choosing 'today'.
 */
export function resolveTerm(term, now, date) {
  if (term === 'today') return { term, expiresAt: endOfDay(now) };
  if (term in TERM_DAYS) return { term, expiresAt: addDays(now, TERM_DAYS[term]) };
  if (term === 'custom') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
    if (!match) throw new RangeError('bad-date');
    const [, y, m, d] = match.map(Number);
    const day = new Date(y, m - 1, d);
    if (day.getFullYear() !== y || day.getMonth() !== m - 1 || day.getDate() !== d) throw new RangeError('bad-date');
    if (daysBetween(now, day) < 0) throw new RangeError('past-date');
    if (daysBetween(now, day) === 0) return resolveTerm('today', now);
    return { term, expiresAt: endOfDay(day) };
  }
  throw new RangeError('bad-term');
}

export function gapFor(item, limits = LIMITS) {
  return item.term === 'today' ? limits.todayGap : limits.reminderGap;
}

/** When the reminder is due. Never later than the mandatory gap before the end. */
export function reminderAt(item, limits = LIMITS, daysBefore = 1) {
  const latest = item.expiresAt - gapFor(item, limits);
  if (item.term === 'today') return latest;
  const wanted = item.expiresAt - daysBefore * limits.reminderGap;
  const half = item.startedAt + (item.expiresAt - item.startedAt) / 2;
  return Math.min(latest, Math.max(wanted, half));
}

/** The earliest moment the file can really go, which is later than expiresAt after a late reminder. */
export function removalAt(item, now, limits = LIMITS) {
  const gap = gapFor(item, limits);
  if (item.reminder) return Math.max(item.expiresAt, item.reminder.shownAt + gap);
  return Math.max(item.expiresAt, now + (now >= item.expiresAt - gap ? gap : 0));
}

/** 1 = just added or extended, 0 = past its date. */
export function freshness(item, now) {
  const total = item.expiresAt - item.startedAt;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, (item.expiresAt - now) / total));
}

export function stage(item, now) {
  if (item.expiresAt - now <= DAY) return 'last';
  return freshness(item, now) <= 1 / 3 ? 'ending' : 'fresh';
}

export function extend(item, now, days = 7) {
  const base = Math.max(now, item.expiresAt);
  return { term: '7d', startedAt: now, expiresAt: addDays(base, days) };
}

export function needsAnswer(item, now, limits = LIMITS) {
  if (item.ask === 'missing' || item.ask === 'replaced') return true;
  if (item.hold && item.hold !== 'in-use') return true;
  return Boolean(item.ask) && item.expiresAt - now <= limits.reminderGap;
}

export function groupItems(items, now, limits = LIMITS) {
  const groups = { attention: [], today: [], week: [], later: [] };
  const sorted = [...items].sort((a, b) => a.expiresAt - b.expiresAt || a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const item of sorted) {
    const days = daysBetween(now, removalAt(item, now, limits));
    if (needsAnswer(item, now, limits)) groups.attention.push(item);
    else if (days <= 0) groups.today.push(item);
    else if (days <= 7) groups.week.push(item);
    else groups.later.push(item);
  }
  return groups;
}
