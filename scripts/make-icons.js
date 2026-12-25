// Draws the app icon and the tray icons from one description. Run: npx electron scripts/make-icons.js
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, nativeImage } from 'electron';

const root = path.join(import.meta.dirname, '..');

/** A ring with a small gap, and a page with a folded corner inside. Small sizes get fewer details. */
function drawing(size, { ring, page, tile }) {
  const small = size <= 24;
  const stroke = small ? 11 : 8;
  const r = tile ? (small ? 36 : 33) : 43;
  const length = 2 * Math.PI * r;
  const gap = length * (small ? 0.16 : 0.12);
  const scale = tile ? 1 : 1.25;
  const sheet = small
    ? '<path d="M39 34h14l9 9v23h-23z"/>'
    : '<path d="M40 33.500a3 3 0 0 1 3-3h10.500l9.500 9.500v26.500a3 3 0 0 1-3 3h-17a3 3 0 0 1-3-3z"/><path class="fold" d="M53.500 30.500v6.500a3 3 0 0 0 3 3h6.500z"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">
    ${tile ? `<rect x="2" y="2" width="96" height="96" rx="24" fill="${tile}"/>` : ''}
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="${ring}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${length - gap - (small ? 0 : stroke)} ${length}" transform="rotate(-90 50 50)"/>
    <g fill="${page}" transform="translate(50 50) scale(${scale}) translate(-51.500 -50)"><style>.fold{fill:${ring}}</style>${sheet}</g>
  </svg>`;
}

async function render(window, size, look) {
  const code = `new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = reject;
    image.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(drawing(size, look))});
  })`;
  return nativeImage.createFromDataURL(await window.webContents.executeJavaScript(code)).toPNG();
}

function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await window.loadURL('data:text/html,<body>');
  const many = async (sizes, look) => {
    const images = [];
    for (const size of sizes) images.push({ size, png: await render(window, size, look) });
    return ico(images);
  };
  const main = { ring: '#3ED598', page: '#FFFFFF', tile: '#17212B' };
  const images = path.join(root, 'src', 'ui', 'images');
  mkdirSync(images, { recursive: true });
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  writeFileSync(path.join(root, 'build', 'icon.ico'), await many([16, 20, 24, 32, 40, 48, 64, 128, 256], main));
  writeFileSync(path.join(root, 'docs', 'icon.png'), await render(window, 256, main));
  writeFileSync(path.join(images, 'tray-dark.ico'), await many([16, 20, 24, 32, 48], { ring: '#3ED598', page: '#FFFFFF' }));
  writeFileSync(path.join(images, 'tray-light.ico'), await many([16, 20, 24, 32, 48], { ring: '#0F8F5C', page: '#17212B' }));
  app.quit();
});
