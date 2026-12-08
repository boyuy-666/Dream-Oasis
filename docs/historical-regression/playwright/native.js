const { chromium } = require('playwright');
(async () => {
  const [, , out, ...steps] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  for (const s of steps) {
    const [kind, arg, name] = s.split('|');
    if (kind === 'go') { await p.goto('http://localhost:8770' + arg, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200); }
    if (kind === 'click') { await p.getByText(arg, { exact: true }).first().click({ force: true }); await p.waitForTimeout(900); }
    if (kind === 'scroll') { await p.mouse.move(196, 400); await p.mouse.wheel(0, +arg); await p.waitForTimeout(600); }
    if (kind === 'type') { await p.locator('textarea').first().fill(arg); await p.waitForTimeout(300); }
    if (kind === 'wait') await p.waitForTimeout(+arg);
    if (kind === 'tap') { const [x, y] = arg.split(',').map(Number); await p.mouse.click(x, y); await p.waitForTimeout(300); }
    if (name) await p.screenshot({ path: `${out}/${name}.png` });
  }
  console.log(JSON.stringify(errs.slice(0, 6)));
  await b.close();
})();
