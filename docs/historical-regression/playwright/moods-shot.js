const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
(async () => {
  const [, , out, seedPath] = process.argv; const seed = require(seedPath);
  seed[0] = { ...seed[0], mood: 'curious', moods: ['curious', 'eerie', 'excited'] };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
  await p.goto('http://localhost:8770/'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);
  await p.goto('http://localhost:8770/card/101', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.getByLabel(/^Emotions:/).scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/s1-detail-emotions.png` });
  await p.goto('http://localhost:8770/edit/101', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.getByLabel('More feelings, 1 selected').scrollIntoViewIfNeeded(); await p.getByLabel('More feelings, 1 selected').click(); await p.waitForTimeout(500);
  await p.getByText('How did it feel?').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/s2-edit-expanded.png` });
  await b.close();
})();
