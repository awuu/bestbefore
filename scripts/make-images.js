// Puts screenshots side by side for the README and draws the preview picture of the repository.
// Run after `node scripts/screens.js 1.5 en`: npx electron scripts/make-images.js
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';

const root = path.join(import.meta.dirname, '..');
const shot = (name) => `data:image/png;base64,${readFileSync(path.join(root, '.tmp', 'shots', '1.5', `en-${name}.png`)).toString('base64')}`;
const font = readFileSync(path.join(root, 'src', 'ui', 'fonts', 'onest-latin-wght-normal.woff2')).toString('base64');
const icon = readFileSync(path.join(root, 'docs', 'icon.png')).toString('base64');

const row = (background, names) => `<style>body{margin:0;overflow:hidden;background:${background};display:flex;gap:36px;justify-content:center;align-items:center;height:760px}
  img{height:680px;border-radius:14px;box-shadow:0 18px 50px rgb(8 16 26/.28),0 0 0 1px rgb(120 140 160/.18)}</style>${names.map((n) => `<img src="${shot(n)}">`).join('')}`;
const PICTURES = {
  'light.png': [1440, 760, row('#D9E4EE', ['light-07-list', 'light-08-detail', 'light-15-folders'])],
  'dark.png': [1440, 760, row('#060A0F', ['dark-07-list', 'dark-21-reminder', 'dark-16-history'])],
  'social.png': [1280, 640, `<style>@font-face{font-family:Onest;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
    body{margin:0;height:640px;background:#EEF3F8;color:#17212B;font-family:Onest;display:flex;overflow:hidden}
    div{padding:150px 0 0 90px;width:620px}h1{font-size:76px;font-weight:650;letter-spacing:-.02em;margin:26px 0 18px}p{font-size:32px;line-height:1.35;color:#566574;margin:0}
    .shot{height:800px;margin:70px 0 0 60px;border-radius:18px;box-shadow:0 24px 70px rgb(8 16 26/.25)}</style>
    <div><img width="104" src="data:image/png;base64,${icon}"><h1>BestBefore</h1><p>Give files a best-before date.<br>They clean themselves up.</p></div><img class="shot" src="${shot('light-07-list')}">`],
};

app.setPath('userData', path.join(os.tmpdir(), `bestbefore-images-${process.pid}`));
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.on('window-all-closed', () => {}); // the next picture opens a new window
app.whenReady().then(async () => {
  for (const [name, [width, height, html]] of Object.entries(PICTURES)) {
    const window = new BrowserWindow({ show: false, useContentSize: true, width, height, webPreferences: { offscreen: true } });
    await window.loadURL('about:blank');
    await window.webContents.executeJavaScript(`document.body.innerHTML = ${JSON.stringify(html)}; Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]).then(() => 1)`);
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    writeFileSync(path.join(root, 'docs', name), (await window.webContents.capturePage()).toPNG());
    window.destroy();
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
