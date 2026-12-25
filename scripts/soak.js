// Runs the app in the background and watches its memory. Checks run every second instead of every
// five minutes, so two hours stand for about 25 days. Run: node scripts/soak.js [minutes]
import { DAY, entry, launch, sandbox, saved, seed } from '../e2e/helpers.js';

const minutes = Number(process.argv[2] ?? 120);
const box = await sandbox();
let app;
try {
  const items = [];
  for (let i = 0; i < 60; i += 1) items.push(await entry(box, `Downloads/file-${i}.txt`, { to: (i + 10) * DAY }));
  await seed(box, { items, settings: { background: true } });
  ({ app } = await launch(box, { env: { BESTBEFORE_FAST: '1' } }));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  const megabytes = () => app.evaluate(({ app: a }) => Math.round(a.getAppMetrics().reduce((sum, p) => sum + p.memory.privateBytes, 0) / 1024));
  const samples = [];
  for (let i = 0; i <= minutes; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 60_000); });
    samples.push(await megabytes());
    if (i % 10 === 0) console.log(`${i + 1} min: ${samples.at(-1)} MB`);
  }
  const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const quarter = Math.max(1, Math.floor(samples.length / 4));
  const [before, after] = [median(samples.slice(quarter, 2 * quarter)), median(samples.slice(-quarter))];
  console.log(`second quarter ${before} MB, last quarter ${after} MB, files still listed: ${(await saved(box)).items.length}`);
  if (after > before * 1.1 + 5) throw new Error('memory grows');
  console.log('memory is steady');
} finally {
  await app?.close().catch(() => {});
  await box.clean();
}
