// Starts the packed app with an empty data folder and stops before the first answer, so nothing is
// written to Windows. Shows that the parts outside the archive load. Run after: npm run build
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { sampleFile, sandbox, until } from '../e2e/helpers.js';

const program = path.resolve(process.argv[2] ?? 'dist/win-unpacked/BestBefore.exe');
const box = await sandbox();
const file = await sampleFile(box, 'Downloads/sample.pdf');
const child = spawn(program, [`--user-data-dir=${box.data}`, '--remote-debugging-port=9377'], { stdio: 'ignore' });
let ended = false;
child.once('exit', () => { ended = true; });
try {
  const browser = await until(() => chromium.connectOverCDP('http://127.0.0.1:9377').catch(() => null), 60_000);
  const page = await until(() => browser.contexts()[0].pages()[0]);
  await page.locator('.choice').first().waitFor();
  assert.equal(await page.locator('.choice').count(), 4);
  const [result] = await page.evaluate((p) => window.app.examine([p]), file);
  assert.equal(result.ok, true, JSON.stringify(result));
  const { version } = await page.evaluate(() => window.app.state());
  await page.evaluate(() => window.close());
  await until(() => ended, 60_000);
  console.log(`packed app ${version}: starts, reads files, closes completely`);
} finally {
  if (!ended) child.kill();
  await box.clean();
}
