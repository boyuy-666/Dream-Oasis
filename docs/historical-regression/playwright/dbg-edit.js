const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'America/Los_Angeles' })).newPage();
  await p.clock.setFixedTime(new Date('2026-11-17T10:00:00-08:00'));
  await p.goto('http://localhost:8770/'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, ['dream-oasis:dreams:v1', require(process.argv[2])]);
  for (const viaCard of [false, true]) {
    if (viaCard) { await p.goto('http://localhost:8770/card/c1', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000); await p.getByLabel('Edit dream', { exact: true }).click(); }
    else await p.goto('http://localhost:8770/edit/c1', { waitUntil: 'networkidle' });
    await p.waitForTimeout(1100);
    await p.getByLabel('Place').fill('x');
    await p.getByLabel('Cancel editing').click(); await p.waitForTimeout(800);
    console.log(viaCard ? 'via card:' : 'direct:', new URL(p.url()).pathname, 'dialog=', await p.getByText('Unsaved changes', { exact: true }).count());
  }
  await b.close();
})();
