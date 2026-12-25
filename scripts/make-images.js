// Puts screenshots together for the README and draws the preview picture of the repository.
// Needs `node scripts/screens.js 1.5` and the quick look shots from e2e/look.test.js in .tmp/shots/look
// (BESTBEFORE_SHOTS=.tmp/shots/look). Run: npx electron scripts/make-images.js
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';

const root = path.join(import.meta.dirname, '..');
const png = (...parts) => `data:image/png;base64,${readFileSync(path.join(root, ...parts)).toString('base64')}`;
const shot = (name) => png('.tmp', 'shots', '1.5', `${name}.png`);
const looked = (name) => png('.tmp', 'shots', 'look', `${name}.png`);
const font = (set) => `@font-face{font-family:Onest;font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync(path.join(root, 'src', 'ui', 'fonts', `onest-${set}-wght-normal.woff2`)).toString('base64')})`;
const icon = png('docs', 'icon.png');

const LIGHT = { back: '#D9E4EE', text: '#17212B', quiet: '#4A5967', edge: 'rgb(120 140 160/.18)', shade: 'rgb(8 16 26/.26)' };
const DARK = { back: '#080D13', text: '#EEF3F8', quiet: '#A3B1BE', edge: 'rgb(150 170 190/.2)', shade: 'rgb(0 0 0/.6)' };

const base = (look, extra) => `<style>${font('latin')}}${font('cyrillic')};unicode-range:U+0400-04FF}
  *{box-sizing:border-box}body{margin:0;overflow:hidden;height:100vh;background:${look.back};color:${look.text};font-family:Onest,'Microsoft YaHei UI'}
  img.w{border-radius:14px;box-shadow:0 18px 50px ${look.shade},0 0 0 1px ${look.edge}}${extra}</style>`;

/** Windows side by side, each with a short caption below. */
const row = (look, shots, height = 640) => `${base(look, `body{display:flex;gap:38px;justify-content:center;align-items:center}
  figure{margin:0;text-align:center}figcaption{font-size:21px;font-weight:550;margin-top:20px;color:${look.quiet}}img.w{height:${height}px;display:block}`)}
  ${shots.map(([src, caption]) => `<figure><img class="w" src="${src}"><figcaption>${caption}</figcaption></figure>`).join('')}`;

const hero = (look, first, second) => `${base(look, `.t{position:absolute;left:92px;top:168px;width:600px}h1{font-size:84px;font-weight:650;letter-spacing:-.025em;line-height:1;margin:30px 0 22px}
  p{font-size:34px;line-height:1.35;color:${look.quiet};margin:0}.a,.b{position:absolute;height:680px}.a{right:430px;top:90px}.b{right:70px;top:150px}`)}
  <div class="t"><img width="112" src="${icon}"><h1>BestBefore</h1><p>Give files a best-before date.<br>They clean themselves up.</p></div>
  <img class="w a" src="${first}"><img class="w b" src="${second}">`;

const PICTURES = {
  'hero-light.png': [1600, 720, hero(LIGHT, shot('en-light-07-list'), shot('en-light-21-reminder'))],
  'hero-dark.png': [1600, 720, hero(DARK, shot('en-dark-07-list'), shot('en-dark-21-reminder'))],
  'light.png': [1440, 780, row(LIGHT, [[shot('en-light-08-detail'), 'One file'], [shot('en-light-09-calendar'), 'Any date'], [shot('en-light-15-folders'), 'Rules for folders']])],
  'dark.png': [1440, 780, row(DARK, [[shot('en-dark-07-list'), 'What goes next'], [shot('en-dark-21-reminder'), 'A reminder first'], [shot('en-dark-16-history'), 'History']])],
  'safety.png': [1440, 780, row(LIGHT, [[shot('en-light-10-trouble'), 'Says why a file stays'], [shot('en-light-11-changed'), 'Asks after an edit'], [shot('en-light-13-batch-clock'), 'Stops when unsure']])],
  'start.png': [1440, 780, row(LIGHT, [[shot('en-light-01-language'), 'Pick a language'], [shot('en-light-02-background'), 'One question'], [shot('en-light-03-empty'), 'Ready']])],
  'languages.png': [1860, 780, row(DARK, [[shot('en-light-07-list'), 'English'], [shot('pl-dark-07-list'), 'Polski'], [shot('zh-CN-light-07-list'), '简体中文'], [shot('ru-dark-07-list'), 'Русский']])],
  'look.png': [1500, 420, row(LIGHT, [[looked('view.png'), 'Pictures'], [looked('film.mp4'), 'Films'], [looked('invoice.pdf'), 'PDF']], 0).replace('height:0px', 'width:440px')],
  'social.png': [1280, 640, `${base({ ...LIGHT, back: '#EEF3F8' }, `div{padding:150px 0 0 90px;width:620px}body{display:flex}h1{font-size:76px;font-weight:650;letter-spacing:-.02em;margin:26px 0 18px}
    p{font-size:32px;line-height:1.35;color:#4A5967;margin:0}.shot{height:800px;margin:70px 0 0 60px}`)}
    <div><img width="104" src="${icon}"><h1>BestBefore</h1><p>Give files a best-before date.<br>They clean themselves up.</p></div><img class="w shot" src="${shot('en-light-07-list')}">`],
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
