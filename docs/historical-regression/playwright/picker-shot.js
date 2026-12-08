const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 393, height: 852 } })).newPage();
  await p.goto('http://localhost:8770/'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, ['dream-oasis:dreams:v1', require(process.argv[2])]);
  await p.goto('http://localhost:8770/record', { waitUntil: 'networkidle' }); await p.waitForTimeout(1100);
  await p.getByLabel(/^Dream date: /).click(); await p.waitForTimeout(900);
  await p.screenshot({ path: process.argv[3] + '/c1b-picker-realclock.png' });
  await p.goto('http://localhost:8770/card/c1', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
  await p.getByLabel('Edit dream', { exact: true }).click(); await p.waitForTimeout(1100);
  await p.screenshot({ path: process.argv[3] + '/c6-edit-date.png' });
  await b.close();
})();
