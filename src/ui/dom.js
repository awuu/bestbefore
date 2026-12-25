// Small building blocks. Text always goes in as text, never as HTML.
import { icon, svg } from './icons.js';

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function button(text, onclick, { kind = 'plain', iconName, ...rest } = {}) {
  return el('button', { type: 'button', class: `button ${kind}`, onclick, ...rest }, iconName && icon(iconName, 20), el('span', {}, text));
}

export function iconButton(name, label, onclick, extra = {}) {
  return el('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick, ...extra }, icon(name, 22));
}

/** The freshness ring. `level` runs from 1 (full) to 0. */
export function ring(size = 44) {
  const box = { cx: 22, cy: 22, r: 19.5, pathLength: 100 };
  const value = svg('circle', { ...box, class: 'ring-value' });
  const node = el('span', { class: 'ring' },
    svg('svg', { viewBox: '0 0 44 44', width: size, height: size, 'aria-hidden': 'true' },
      svg('circle', { ...box, class: 'ring-track' }), value));
  let last = null;
  node.set = (level, stage) => {
    // Something is always visible, so an almost finished ring does not look like a missing one.
    const length = Math.max(3, Math.min(100, level * 100));
    const from = last;
    last = length;
    value.style.strokeDasharray = `${length} 100`;
    node.dataset.stage = stage;
    if (from === null || Math.abs(from - length) < 1 || calm()) return;
    value.animate([{ strokeDasharray: `${from} 100` }, { strokeDasharray: `${length} 100` }],
      { duration: 350, easing: 'cubic-bezier(.3,.7,.2,1)' });
  };
  return node;
}

function arrows(event, buttons, act) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const index = buttons.indexOf(document.activeElement);
  const target = buttons[(index + step + buttons.length) % buttons.length];
  target.focus();
  act(target);
}

/** A segmented control. options: [[value, text], ...] */
export function segments({ label, options, value, onchange, role = 'radiogroup', columns }) {
  const itemRole = role === 'tablist' ? 'tab' : 'radio';
  const selected = role === 'tablist' ? 'aria-selected' : 'aria-checked';
  const buttons = options.map(([key, text]) => el('button', {
    type: 'button', class: 'segment', role: itemRole, 'data-value': key, onclick: () => choose(key),
  }, text));
  const node = el('div', { class: 'segments', role, 'aria-label': label }, el('span', { class: 'thumb' }), buttons);
  const perRow = columns ?? options.length;
  node.style.setProperty('--columns', perRow);
  node.style.setProperty('--rows', Math.ceil(options.length / perRow));
  node.set = (next) => {
    const index = options.findIndex(([key]) => key === next);
    node.style.setProperty('--x', index % perRow);
    node.style.setProperty('--y', Math.floor(index / perRow));
    buttons.forEach((b, i) => {
      b.setAttribute(selected, String(i === index));
      b.tabIndex = i === index ? 0 : -1;
    });
  };
  function choose(key) {
    node.set(key);
    onchange(options.find(([k]) => k === key)[0]);
  }
  node.addEventListener('keydown', (event) => arrows(event, buttons, (b) => b.click()));
  node.set(value);
  return node;
}

export function toggle({ label, value, onchange }) {
  const node = el('button', {
    type: 'button', role: 'switch', class: 'switch', 'aria-label': label, 'aria-checked': String(value),
    onclick: () => {
      const next = node.getAttribute('aria-checked') !== 'true';
      node.setAttribute('aria-checked', String(next));
      onchange(next);
    },
  }, el('span', { class: 'knob' }));
  return node;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Folds a row away and removes it. */
export function fold(node) {
  if (calm() || !node.isConnected) {
    node.remove();
    return;
  }
  node.inert = true;
  node.style.overflow = 'hidden';
  node.animate([{ height: `${node.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }],
    { duration: 240, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.finally(() => node.remove());
}

/** A sheet that rises from the bottom. Built on <dialog>, so focus and Escape work by themselves. */
export function sheet(label, fill, { onclose } = {}) {
  const body = el('div', { class: 'sheet-body' });
  const node = el('dialog', { class: 'sheet', 'aria-label': label }, body);
  const close = () => node.open && node.close();
  node.refresh = () => {
    const content = fill(close);
    if (content === false) return; // nothing changed, so the focus stays where it is
    if (!content) {
      close();
      return;
    }
    const focused = node.open && body.contains(document.activeElement);
    body.replaceChildren(...[content].flat().filter(Boolean));
    if (focused) body.querySelector('button')?.focus({ focusVisible: false });
  };
  node.addEventListener('click', (event) => { if (event.target === node) close(); });
  node.addEventListener('close', () => {
    onclose?.();
    setTimeout(() => node.remove(), calm() ? 0 : 260);
  });
  document.body.append(node);
  node.refresh();
  if (body.childNodes.length) node.showModal();
  else node.remove();
  return node;
}
