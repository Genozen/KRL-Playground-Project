// Optional browser check (needs Playwright: npm i -D playwright && npx playwright install chromium)
// Loads dist/index.html with the network blocked, runs example 03 for a few seconds,
// opens the KRL reference, and saves screenshots to build/.
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('Playwright not installed; skipping browser smoke test.'); process.exit(0); }
const path = require('path');
(async () => {
  const exe = process.env.CHROME_PATH;
  const b = await chromium.launch(Object.assign({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }, exe ? { executablePath: exe } : {}));
  const errors = [];
  for (const [name, vp] of [['desktop', { width: 1600, height: 950 }], ['phone', { width: 390, height: 700 }]]) {
    const pg = await b.newPage({ viewport: vp });
    pg.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    await pg.route(/^https?:/, r => r.abort());
    await pg.goto('file://' + path.join(__dirname, '../dist/index.html'));
    await pg.waitForTimeout(1500);
    await pg.click('#kStart'); await pg.waitForTimeout(4000);
    await pg.screenshot({ path: path.join(__dirname, `../build/smoke-${name}.png`) });
    await pg.click('[data-tab=help]'); await pg.click('#helpSeg [data-v=refBody]'); await pg.waitForTimeout(300);
    await pg.click('#refBody a[href="#motion-commands"]'); await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(__dirname, `../build/smoke-${name}-reference.png`) });
    const state = await pg.evaluate(() => document.getElementById('hudState').textContent);
    if (!/Running|Stopped/.test(state)) errors.push(`${name}: program not running (${state})`);
    await pg.close();
  }
  await b.close();
  if (errors.length) { console.log('FAIL\n' + errors.join('\n')); process.exit(1); }
  console.log('Browser smoke test passed; screenshots in build/');
})();
