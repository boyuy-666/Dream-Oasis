const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 393, height: 852 } })).newPage();
  await p.goto('http://localhost:8770/'); await p.evaluate(() => localStorage.clear());
  await p.goto('http://localhost:8770/record', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
  await p.getByText('Detailed record', { exact: true }).click(); await p.waitForTimeout(300);
  await p.getByLabel('Add your own', { exact: true }).fill('Moth'); await p.getByLabel('Add your own', { exact: true }).press('Enter'); await p.waitForTimeout(200);
  await p.getByLabel('Vividness 5', { exact: true }).click(); await p.waitForTimeout(200);
  console.log('moth', await p.getByLabel('Moth', { exact: true }).count(), await p.getByText('Moth', { exact: true }).count());
  console.log(await p.getByLabel('Vividness 5', { exact: true }).evaluate((e) => e.outerHTML.slice(0, 200)));
  await b.close();
})();
