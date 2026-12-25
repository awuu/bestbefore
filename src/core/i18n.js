// Texts come from src/locales only. A value is a string, or an object with plural forms
// (one, few, many, other) chosen by Intl.PluralRules from the `count` parameter.

export const LANGUAGES = { en: 'English', pl: 'Polski', 'zh-CN': '简体中文', ru: 'Русский' };

export function matchLanguage(candidates) {
  for (const candidate of candidates) {
    const base = String(candidate).toLowerCase().split(/[-_]/)[0];
    if (base === 'zh') return 'zh-CN';
    if (base in LANGUAGES) return base;
  }
  return 'en';
}

export function createTranslator(language, texts) {
  const plural = new Intl.PluralRules(language);
  const number = new Intl.NumberFormat(language);
  return (key, params = {}) => {
    let text = texts[key];
    if (text && typeof text === 'object') text = text[plural.select(params.count)] ?? text.other;
    if (typeof text !== 'string') return key;
    return text.replace(/\{(\w+)\}/g, (whole, name) => {
      const value = params[name];
      if (value === undefined) return whole;
      return typeof value === 'number' ? number.format(value) : value;
    });
  };
}
