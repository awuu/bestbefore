// Dates and sizes in words, in the chosen language.
import { daysBetween, HOUR, MINUTE } from './expiry.js';

const cache = new Map();
function formatter(Kind, language, options) {
  const key = Kind.name + language + JSON.stringify(options);
  if (!cache.has(key)) cache.set(key, new Kind(language, options));
  return cache.get(key);
}

export function timeOfDay(time, language) {
  return formatter(Intl.DateTimeFormat, language, { hour: 'numeric', minute: '2-digit' }).format(time);
}

/** "in 3 hours", "tomorrow, 14:00", "on Monday", "in 12 days" */
export function whenInWords(time, now, language, t) {
  const left = time - now;
  const relative = formatter(Intl.RelativeTimeFormat, language, { numeric: 'auto' });
  if (left <= 0) return t('when.now');
  if (left < HOUR) return relative.format(Math.max(1, Math.round(left / MINUTE)), 'minute');
  const days = daysBetween(now, time);
  if (days === 0) return relative.format(Math.round(left / HOUR), 'hour');
  if (days === 1) return t('when.tomorrow', { time: timeOfDay(time, language) });
  if (days < 7) return t(`when.weekday.${new Date(time).getDay()}`);
  return relative.format(days, 'day');
}

/** "Friday, 2 January 2026, 14:30". With `now` it is shorter: no year while it is the current one. */
export function exactDate(time, language, now = null) {
  const sameYear = now !== null && new Date(now).getFullYear() === new Date(time).getFullYear();
  return formatter(Intl.DateTimeFormat, language, {
    weekday: now === null ? 'long' : 'short', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(time);
}

export function shortDate(time, language) {
  return formatter(Intl.DateTimeFormat, language, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  }).format(time);
}

export function fileSize(bytes, language) {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];
  let value = Math.max(bytes, bytes && 1000) / 1000; // "1 kB" says enough about a tiny file
  let unit = 1;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return formatter(Intl.NumberFormat, language, {
    style: 'unit', unit: units[unit], unitDisplay: 'short', maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
  }).format(value);
}
