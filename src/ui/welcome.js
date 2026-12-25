// First start: the language (unless the installer asked already), then one question.
import { LANGUAGES } from '../core/i18n.js';
import { button, el, ring } from './dom.js';
import { icon } from './icons.js';

export function welcomeView(context) {
  const node = el('main', { class: 'welcome' });
  let chosen = null;

  function languageStep() {
    const { state, t } = context;
    chosen ??= state.systemLanguage;
    const options = Object.entries(LANGUAGES).map(([code, name]) => el('button', {
      type: 'button', role: 'radio', lang: code, class: 'choice', 'aria-checked': String(code === chosen),
      onclick: (event) => {
        chosen = code;
        for (const b of event.currentTarget.parentElement.children) b.setAttribute('aria-checked', String(b === event.currentTarget));
      },
    }, el('span', {}, name), icon('check', 20)));
    return [
      el('h1', {}, t('welcome.language')),
      el('div', { class: 'surface choices', role: 'radiogroup', 'aria-label': t('welcome.language') }, options),
      button(t('welcome.next'), () => app.settings({ language: chosen }), { kind: 'primary' }),
    ];
  }

  function backgroundStep() {
    const { t } = context;
    const answer = (key, background) => el('button', { type: 'button', class: 'answer surface', onclick: () => app.welcome({ background }) },
      el('strong', {}, t(`welcome.${key}`)), el('span', {}, t(`welcome.${key}.body`)));
    return [
      el('h1', {}, t('welcome.background.title')),
      el('p', {}, t('welcome.background.body')),
      answer('yes', true),
      answer('no', false),
    ];
  }

  node.update = () => {
    const step = context.state.settings.language ? 'background' : 'language';
    if (node.dataset.step === step) return;
    node.dataset.step = step;
    const mark = ring(72);
    mark.set(0.86, 'fresh');
    mark.append(icon('file', 30));
    node.replaceChildren(mark, ...(step === 'language' ? languageStep() : backgroundStep()));
  };
  return node;
}
