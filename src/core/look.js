// What can be shown in the quick look, and how. Only kinds listed here are ever sent to the window.

const TYPES = {
  image: { png: 'image/png', apng: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' },
  video: { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg' },
  sound: { mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac' },
  pdf: { pdf: 'application/pdf' },
};
const TEXT = 'txt md csv tsv log json xml yml yaml ini cfg conf srt vtt html htm css js mjs ts jsx tsx py java c h cpp cs go rs php rb sql sh bat cmd ps1 reg'.split(' ');

const BY_EXTENSION = new Map(Object.entries(TYPES)
  .flatMap(([kind, list]) => Object.entries(list).map(([extension, type]) => [extension, { kind, type }])));
for (const extension of TEXT) BY_EXTENSION.set(extension, { kind: 'text', type: null });

export const TEXT_LIMIT = 256 * 1024;

/** { kind, type } for a file name, or null when the app cannot show such a file itself. */
export function lookOf(name) {
  const dot = name.lastIndexOf('.');
  return (dot > 0 && BY_EXTENSION.get(name.slice(dot + 1).toLowerCase())) || null;
}

/** The part of a file asked for by a player: { start, end }, null for all of it, or 'bad'. */
export function byteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return 'bad';
  const [, from, to] = match;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : 'bad';
}

const OLD_ENCODINGS = { pl: 'windows-1250', ru: 'windows-1251', 'zh-CN': 'gb18030', en: 'windows-1252' };

/** Readable text, or null when the content is not text. `cut` says that the bytes stop in the middle. */
export function readableText(bytes, language, cut = false) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: cut });
  } catch {
    return new TextDecoder(OLD_ENCODINGS[language] ?? OLD_ENCODINGS.en).decode(bytes);
  }
}
