const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
await p.goto('http://localhost:8765/index.html', { waitUntil: 'networkidle' });
await p.click('.tab--record'); await p.waitForTimeout(600);
console.log(await p.evaluate(() => { const t = document.querySelector('#tabbar'); return { cls: t.className, tf: getComputedStyle(t).transform, h: t.offsetHeight }; }));
await p.locator('#app').screenshot({ path: 'dbg.png' }); console.log(await p.evaluate(() => [...document.elementsFromPoint(640, 900)].slice(0,4).map(e => e.id || e.className)));
await b.close(); })();
