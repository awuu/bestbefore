// The quick look: a separate window that shows one file from the list and can do nothing else to it.
import { removalAt } from '../core/expiry.js';
import { fileSize, whenInWords } from '../core/format.js';
import { button, el } from './dom.js';
import { icon, kindOf } from './icons.js';

export const lookId = new URLSearchParams(location.search).get('id');

export function lookView(context) {
  const name = el('h1', { class: 'one-line' });
  const meta = el('p', { class: 'meta' });
  const stage = el('div', { class: 'look-stage' });
  const node = el('main', { class: 'look' }, el('header', { class: 'look-head' }, name, meta), stage);
  let drawn = false;

  function nothing(item, picture) {
    const { t } = context;
    stage.replaceChildren(picture
      ? el('img', { src: picture, alt: item.name })
      : el('div', { class: 'look-none' }, icon(kindOf(item.name), 56), el('p', {}, t('look.none')),
        button(t('action.reveal'), () => app.reveal(item.id), { kind: 'soft' })));
  }

  async function draw(item) {
    const { t } = context;
    const { kind, text, partial, picture } = await app.look(item.id);
    const src = `bb://file/${item.id}`;
    // A damaged file, or a film in an unknown format, falls back to the picture that Windows has.
    const onerror = () => nothing(item, picture);
    const shown = {
      image: () => el('img', { src, alt: item.name, onerror }),
      video: () => el('video', { src, controls: true, autoplay: true, controlslist: 'nodownload noremoteplayback', disablepictureinpicture: true, onerror }),
      sound: () => el('audio', { src, controls: true, autoplay: true, controlslist: 'nodownload', onerror }),
      pdf: () => el('iframe', { src: `${src}#toolbar=0&navpanes=0`, title: item.name }),
      text: () => el('div', { class: 'look-text', tabindex: 0 }, partial && el('p', { class: 'meta' }, t('look.partial')), el('pre', {}, text)),
    }[kind];
    if (!shown) {
      nothing(item, picture);
      return;
    }
    const content = shown();
    stage.dataset.kind = kind;
    stage.replaceChildren(content);
    if (kind !== 'image') content.focus({ focusVisible: false });
  }

  node.update = () => {
    const { state, t } = context;
    const item = state.items.find((i) => i.id === lookId);
    if (!item) {
      window.close();
      return;
    }
    const { language } = state.settings;
    document.title = item.name;
    name.textContent = item.name;
    name.title = item.name;
    const now = Date.now();
    meta.textContent = item.ask || item.hold ? fileSize(item.size, language)
      : `${fileSize(item.size, language)}, ${whenInWords(removalAt(item, now, state.limits), now, language, t)}`;
    if (!drawn) {
      drawn = true;
      draw(item);
    }
  };
  addEventListener('keydown', (event) => {
    if (event.key === ' ' && !event.target.closest('video, audio, button')) window.close();
  });
  return node;
}
