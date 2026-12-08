const { chromium } = require('playwright');
(async () => {
  const [, , out, seedPath, ...steps] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript((data) => { if (!localStorage.getItem('seeded')) { localStorage.setItem('dream-oasis:dreams:v1', JSON.stringify(data)); localStorage.setItem('seeded', '1'); } }, seed);
  for (const s of steps) {
    const [kind, arg, name] = s.split('|');
    if (kind === 'go') { await p.goto('http://localhost:8770' + arg, { waitUntil: 'networkidle' }); await p.waitForTimeout(1300); }
    if (kind === 'click') { await p.getByText(arg, { exact: true }).first().click({ force: true }); await p.waitForTimeout(900); }
    if (kind === 'label') { await p.getByLabel(arg, { exact: true }).first().click({ force: true }); await p.waitForTimeout(900); }
    if (kind === 'scroll') { await p.mouse.move(196, 500); await p.mouse.wheel(0, +arg); await p.waitForTimeout(700); }
    if (kind === 'wait') await p.waitForTimeout(+arg);
    if (name) await p.screenshot({ path: `${out}/${name}.png` });
  }
  console.log(JSON.stringify(errs.slice(0, 6)));
  await b.close();
})();
