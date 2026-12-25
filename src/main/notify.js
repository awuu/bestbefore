// Windows notifications. A reminder only counts once Windows reports that it was shown.
import { randomUUID } from 'node:crypto';
import { Notification } from 'electron';
import { whenInWords } from '../core/format.js';
import { removalAt } from '../core/expiry.js';

const MANY = 3;

export class Reminders {
  #open = new Map();
  #mine = new Set();

  /** actions: extend(ids), letGo(ids), open(target), shown(ids) */
  constructor(actions) {
    this.actions = actions;
  }

  /** Called once the list is loaded, because a waiting click is delivered at once. */
  listen() {
    Notification.handleActivation((details) => this.#left(details));
  }

  /**
   * A notification left behind by an earlier run, for example after a power cut. Only "keep" is
   * carried out right away, because it can never lose a file. Everything else opens the list.
   */
  #left({ type, actionIndex, arguments: text }) {
    const id = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(text ?? '')?.[0];
    if (this.#mine.has(id)) return; // handled by the notification itself
    if (id && type === 'action' && actionIndex === 0) this.actions.extend([id]);
    this.actions.open(id ? { item: id } : { view: 'files' });
  }

  show(items, { t, language, now, limits }) {
    const waiting = items.filter((item) => !this.#open.has(item.id));
    if (waiting.length === 0) return;
    if (waiting.length > MANY) {
      this.#many(waiting, t);
      return;
    }
    for (const item of waiting) {
      // Counted as if shown now, so the text names the moment the file can really go.
      const at = removalAt({ ...item, reminder: { shownAt: now } }, now, limits);
      const when = whenInWords(at, now, language, t);
      const text = item.ask ? `toast.${item.ask}` : 'toast.one';
      this.#notify([item], t(`${text}.title`, { name: item.name, when }), t(`${text}.body`, { when }), [
        [t('action.keep7'), () => this.actions.extend([item.id])],
        [t('action.letGo'), () => this.actions.letGo([item.id])],
      ], { item: item.id });
    }
  }

  #many(items, t) {
    const names = items.slice(0, MANY).map((i) => i.name).join(', ');
    const rest = items.length - MANY;
    this.#notify(items, t('toast.many.title', { count: items.length }), t('toast.many.body', { names, count: rest }), [
      [t('action.showList'), () => this.actions.open({ view: 'files' })],
    ], { view: 'files' });
  }

  #notify(items, title, body, buttons, target) {
    const id = target.item ?? randomUUID();
    this.#mine.add(id);
    const toast = new Notification({
      id, title, body, timeoutType: 'never', actions: buttons.map(([text]) => ({ type: 'button', text })),
    });
    const ids = items.map((i) => i.id);
    const forget = () => { for (const id of ids) this.#open.delete(id); };
    for (const id of ids) this.#open.set(id, toast);
    toast.on('show', () => this.actions.shown(ids));
    toast.on('failed', forget);
    toast.on('close', forget);
    toast.on('click', () => { forget(); this.actions.open(target); });
    toast.on('action', (details, index) => {
      forget();
      buttons[details.actionIndex ?? index]?.[1]();
    });
    toast.show();
  }

  /** Takes back notifications about files that no longer need one. */
  withdraw(isStillWaiting) {
    for (const [id, toast] of [...this.#open]) {
      if (isStillWaiting(id)) continue;
      this.#open.delete(id);
      if (![...this.#open.values()].includes(toast)) toast.close();
    }
  }
}
