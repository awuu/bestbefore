import path from 'node:path';
import { Menu, nativeImage, nativeTheme, Tray } from 'electron';
import { ROOT } from './config.js';

let tray = null;

const icon = () => nativeImage.createFromPath(
  path.join(ROOT, 'ui', 'images', nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'tray-dark.ico' : 'tray-light.ico'),
);

export function showTray({ t, open, quit }) {
  if (!tray) {
    tray = new Tray(icon());
    tray.on('click', open);
    nativeTheme.on('updated', () => tray?.setImage(icon()));
  }
  tray.setToolTip('BestBefore');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('tray.open'), click: open },
    { type: 'separator' },
    { label: t('tray.quit'), click: quit },
  ]));
}

export function hideTray() {
  tray?.destroy();
  tray = null;
}
