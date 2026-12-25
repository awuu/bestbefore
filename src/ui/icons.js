// One line-icon set drawn for this app: 24 px grid, 1.75 px stroke, round ends.
const SVG = 'http://www.w3.org/2000/svg';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M9 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4',
  back: 'M14.5 6 8.5 12l6 6',
  next: 'M9.5 6l6 6-6 6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'M5.5 12.5l4.2 4.2 8.8-9.2',
  calendar: 'M5 7.5A1.5 1.5 0 0 1 6.500 6h11A1.500 1.500 0 0 1 19 7.500v10a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 17.500zM5 10.500h14M9 4v3.500M15 4v3.500',
  folder: 'M4 8a2 2 0 0 1 2-2h3.300l2 2.200H18a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
  bin: 'M5 7.500h14M10 4.500h4M7 7.500l.8 10.600a1.500 1.500 0 0 0 1.500 1.400h5.400a1.500 1.500 0 0 0 1.500-1.400L17 7.500M10.500 11v5M13.500 11v5',
  file: 'M7 5.500A1.500 1.500 0 0 1 8.500 4H13l4.500 4.500v10a1.500 1.500 0 0 1-1.500 1.500H8.500A1.500 1.500 0 0 1 7 18.500zM13 4v4.500h4.500',
  text: 'M7 5.500A1.500 1.500 0 0 1 8.500 4H13l4.500 4.500v10a1.500 1.500 0 0 1-1.500 1.500H8.500A1.500 1.500 0 0 1 7 18.500zM13 4v4.500h4.500M10 12.500h4.500M10 16h3',
  image: 'M4.500 7A1.500 1.500 0 0 1 6 5.500h12A1.500 1.500 0 0 1 19.500 7v10a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 17zM5 16.500l4-4 3 3 2.500-2.500 4.500 4.500M15 8.800a.9.9 0 1 0 0 1.800.9.9 0 0 0 0-1.800',
  sheet: 'M5 7a1.500 1.500 0 0 1 1.500-1.500h11A1.500 1.500 0 0 1 19 7v10a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 17zM5 10h14M5 14.200h14M10 10v8.500',
  archive: 'M5 8.500h14v9a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 17.500zM5 8.500 6.800 5h10.400L19 8.500M12 5v3.500M10 12.500h4',
  program: 'M4.500 7A1.500 1.500 0 0 1 6 5.500h12A1.500 1.500 0 0 1 19.500 7v10a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 17zM4.500 9.500h15M12 11.500v4M10 13.800l2 2 2-2',
  sound: 'M9.500 17V7l8-1.800V15M9.500 17a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0M17.500 15a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0',
  video: 'M4.500 8A1.500 1.500 0 0 1 6 6.500h8A1.500 1.500 0 0 1 15.500 8v8a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 16zM15.500 11l4-2.500v7l-4-2.500',
  outside: 'M10 6H7.500A1.500 1.500 0 0 0 6 7.500v9A1.500 1.500 0 0 0 7.500 18h9a1.500 1.500 0 0 0 1.500-1.500V14M13.500 5.500h5v5M18.200 5.800 11.500 12.500',
  eye: 'M3.500 12S6.500 6.500 12 6.500 20.500 12 20.500 12 17.500 17.500 12 17.500 3.500 12 3.500 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  question: 'M9.300 9.500a2.800 2.800 0 1 1 4.300 2.300c-1 .7-1.600 1.200-1.600 2.400M12 17.300v.1',
};

const KINDS = {
  text: 'pdf doc docx txt md rtf odt pages epub',
  image: 'png jpg jpeg gif webp bmp svg heic tif tiff psd ico',
  sheet: 'xls xlsx csv ods numbers',
  archive: 'zip rar 7z tar gz xz iso',
  program: 'exe msi msix bat cmd ps1 appx',
  sound: 'mp3 wav flac ogg m4a aac',
  video: 'mp4 mkv mov avi webm',
};
const BY_EXTENSION = new Map(Object.entries(KINDS).flatMap(([kind, list]) => list.split(' ').map((e) => [e, kind])));

export const kindOf = (name) => BY_EXTENSION.get(name.split('.').pop().toLowerCase()) ?? 'file';

export function svg(tag, attributes, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export function icon(name, size = 24) {
  return svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'icon', 'aria-hidden': 'true' },
    svg('path', { d: PATHS[name] }));
}
