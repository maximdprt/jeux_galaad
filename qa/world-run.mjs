// Renders the world harness on each map and saves screenshots. Usage: node qa/world-run.mjs [port]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const port = process.argv[2] || '5178';
mkdirSync('qa/captures', { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
let ok = true;
for (const map of [0, 1, 2]) {
  for (const shot of ['overview', 'octo', 'fps']) {
    await page.goto(`http://localhost:${port}/qa/world-harness.html?map=${map}&shot=${shot}`);
    await page.waitForFunction(() => window.__READY__ === true, null, { timeout: 60000 });
    const r = await page.evaluate(() => window.__W__.advance(2.5, true));
    await page.waitForTimeout(100);
    await page.screenshot({ path: `qa/captures/world-${map}-${shot}.png` });
    console.log(`map ${map} ${shot}: build ${r.buildMs.toFixed(0)} ms, grounded ${r.grounded}, proj ${r.proj}, errors ${r.errors.length}`);
    if (r.errors.length) { ok = false; console.log(r.errors); }
  }
}
const ms = await page.evaluate(() => window.__W__.timeRender(20));
console.log(`avg frame (swiftshader, includes sim): ${ms.toFixed(1)} ms`);
console.log(logs.filter((l) => !/GPU stall|swiftshader|WebGL/i.test(l)).slice(0, 20).join('\n'));
await browser.close();
process.exit(ok ? 0 : 1);
