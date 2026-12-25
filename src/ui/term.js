// The five choices and the calendar behind "Another date".
import { resolveTerm, addDays, startOfDay } from '../core/expiry.js';
import { exactDate } from '../core/format.js';
import { el, iconButton } from './dom.js';
import { icon } from './icons.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function calendar({ language, t, onpreview, onchoose }) {
  const today = startOfDay(Date.now());
  const locale = new Intl.Locale(language);
  const first = (locale.getWeekInfo?.() ?? locale.weekInfo ?? { firstDay: 1 }).firstDay % 7;
  const monthName = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' });
  const dayName = new Intl.DateTimeFormat(language, { weekday: 'short' });
  const fullDay = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let focus = new Date(addDays(today, 1));

  const title = el('strong', { class: 'calendar-title', 'aria-live': 'polite' });
  const grid = el('div', { class: 'calendar-grid' });
  const previous = iconButton('back', t('calendar.previous'), () => turn(-1));
  const node = el('div', { class: 'calendar' },
    el('div', { class: 'calendar-head' }, previous, title, iconButton('next', t('calendar.next'), () => turn(1))),
    el('div', { class: 'calendar-days', 'aria-hidden': 'true' },
      Array.from({ length: 7 }, (_, i) => el('span', {}, dayName.format(new Date(2023, 0, 1 + first + i))))),
    grid);

  function turn(step) {
    const target = new Date(focus.getFullYear(), focus.getMonth() + step, 1);
    focus = target.getTime() < today ? new Date(today) : target;
    draw();
  }

  function draw(takeFocus = false) {
    const month = new Date(focus.getFullYear(), focus.getMonth(), 1);
    title.textContent = monthName.format(month);
    previous.disabled = month.getTime() <= today;
    const blanks = (month.getDay() - first + 7) % 7;
    const days = new Date(focus.getFullYear(), focus.getMonth() + 1, 0).getDate();
    grid.replaceChildren(
      ...Array.from({ length: blanks }, () => el('span')),
      ...Array.from({ length: days }, (_, i) => {
        const day = new Date(focus.getFullYear(), focus.getMonth(), i + 1);
        const preview = () => onpreview(iso(day));
        return el('button', {
          type: 'button', class: 'day', disabled: day.getTime() < today, 'aria-label': fullDay.format(day),
          'aria-current': day.getTime() === today ? 'date' : undefined,
          tabindex: i + 1 === focus.getDate() ? 0 : -1,
          onclick: () => onchoose(iso(day)), onmouseenter: preview, onfocus: preview,
        }, new Intl.NumberFormat(language).format(i + 1));
      }),
    );
    if (takeFocus) grid.querySelector('[tabindex="0"]').focus();
  }

  grid.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const target = new Date(addDays(focus.getTime(), step));
    focus = target.getTime() < today ? new Date(today) : target;
    draw(true);
  });
  draw();
  node.start = () => draw(true);
  return node;
}

/** onchoose(term, date) runs after a single click. `onresize` lets a small window follow the height. */
export function termChooser({ language, t, onchoose, onresize = () => {} }) {
  const line = el('p', { class: 'term-date', 'aria-live': 'polite' });
  const preview = (term, date) => {
    line.textContent = t('pick.until', { date: exactDate(resolveTerm(term, Date.now(), date).expiresAt, language) });
  };
  const quick = ['today', '3d', '7d', '30d'].map((term) => el('button', {
    type: 'button', class: 'term', 'data-term': term, onclick: () => onchoose(term),
    onmouseenter: () => preview(term), onfocus: () => preview(term),
  }, t(`term.${term}`)));

  const days = calendar({ language, t, onpreview: (date) => preview('custom', date), onchoose: (date) => onchoose('custom', date) });
  days.hidden = true;
  const other = el('button', {
    type: 'button', class: 'term-other', 'aria-expanded': 'false',
    onclick: () => {
      days.hidden = !days.hidden;
      other.setAttribute('aria-expanded', String(!days.hidden));
      onresize();
      if (!days.hidden) days.start();
    },
  }, icon('calendar', 20), el('span', {}, t('term.custom')), icon('next', 18));

  const row = el('div', { class: 'terms' }, quick);
  row.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) quick[(quick.indexOf(document.activeElement) + step + 4) % 4].focus();
  });
  preview('7d');
  const node = el('div', { class: 'term-chooser' }, row, other, days, line);
  node.start = () => quick[2].focus({ focusVisible: false });
  return node;
}
