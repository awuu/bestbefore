// The small window that opens next to the cursor after a right-click in Explorer.
import { el, iconButton, ring } from './dom.js';
import { pickTitle, refusals } from './files.js';
import { icon, kindOf } from './icons.js';
import { termChooser } from './term.js';

export function pickerView(context) {
  const node = el('main', { class: 'picker' });
  const fit = () => app.resizePicker(Math.ceil(node.getBoundingClientRect().height));
  let shown = '';

  async function finish(results, chooser, term, date) {
    chooser.inert = true;
    await app.add({ paths: results.filter((r) => r.ok).map((r) => r.path), term, date });
    const mark = ring(56);
    mark.set(0, 'fresh');
    mark.append(icon('check', 24));
    node.replaceChildren(el('div', { class: 'picker-done', role: 'status' }, mark, el('strong', {}, context.t('pick.done'))));
    requestAnimationFrame(() => requestAnimationFrame(() => mark.set(1, 'fresh')));
    setTimeout(() => app.closePicker(), 900);
  }

  node.update = async () => {
    const paths = await app.pickerFiles();
    if (JSON.stringify(paths) === shown || !paths.length) return;
    shown = JSON.stringify(paths);
    const { t, state } = context;
    const results = await app.examine(paths);
    if (JSON.stringify(paths) !== shown) return; // more files arrived in the meantime
    const good = results.filter((r) => r.ok);
    const chooser = good.length > 0 && termChooser({
      language: state.settings.language, t, onresize: fit, onchoose: (term, date) => finish(results, chooser, term, date),
    });
    node.replaceChildren(
      el('header', { class: 'picker-head' },
        el('div', {}, good.length > 0 && el('h1', {}, pickTitle(results, t)),
          good.length === 1 && el('p', { class: 'one-line' }, icon(kindOf(good[0].name), 16), el('span', {}, good[0].name))),
        iconButton('close', t('close'), () => app.closePicker())),
      ...[refusals(results, t), chooser].filter(Boolean));
    if (chooser) chooser.start();
    fit();
  };
  addEventListener('keydown', (event) => { if (event.key === 'Escape') app.closePicker(); });
  return node;
}
