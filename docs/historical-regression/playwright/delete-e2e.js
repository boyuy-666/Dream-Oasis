const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
(async () => {
  const [, , out, seedPath] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const store = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  const raw = () => p.evaluate((k) => localStorage.getItem(k), KEY);
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const dialog = () => p.getByText('Delete this dream?', { exact: true }).count();
  const reseed = async (data) => { await p.goto('http://localhost:8770/'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, data]); };
  const openFromCollection = async (title) => { await p.goto('http://localhost:8770/collection', { waitUntil: 'networkidle' }); await wait(1100); await p.getByLabel(`Open ${title}`, { exact: true }).click(); await wait(1100); };

  await reseed(seed);
  const before = await store();

  // 1-4. Dialog, Keep Dream, outside tap, Escape/back
  await openFromCollection('The Water Whisper');
  ok(url() === '/card/103', 'opened Card Detail from Collection');
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(700);
  ok((await dialog()) === 1, 'Delete dream opens the themed confirmation dialog');
  await p.screenshot({ path: `${out}/x1-delete-dialog.png` });
  await p.getByRole('button', { name: 'Keep Dream', exact: true }).last().click(); await wait(600);
  ok((await dialog()) === 0 && url() === '/card/103' && JSON.stringify(await store()) === JSON.stringify(before), 'Keep Dream closes the dialog and changes nothing');
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.mouse.click(20, 40); await wait(600);
  ok((await dialog()) === 0 && JSON.stringify(await store()) === JSON.stringify(before), 'tapping outside cancels deletion');
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.keyboard.press('Escape'); await wait(600);
  ok((await dialog()) === 0 && JSON.stringify(await store()) === JSON.stringify(before), 'Escape (onRequestClose, the Android back path) cancels deletion');

  // 5-8, 14. Delete Permanently (double-tap) removes exactly one, returns to Collection
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.getByLabel('Delete Permanently', { exact: true }).dblclick(); await wait(1600);
  const after = await store();
  ok(url() === '/collection', `returned to Collection after deletion (${url()})`);
  ok(after.length === before.length - 1 && !after.some((d) => d.id === '103'), 'exactly one dream removed (repeated taps did not delete twice)');
  ok(JSON.stringify(after) === JSON.stringify(before.filter((d) => d.id !== '103')), 'all other stored records unchanged (id, text, card, rarity)');
  ok(await p.getByLabel('Open The Water Whisper', { exact: true }).count() === 0, 'deleted card no longer in the grid');
  ok(await p.getByText(/^1\s*Rare$/).count() >= 0 && (await p.locator('text=Rare').count()) > 0, 'rarity legend rendered');
  const rareChip = await p.getByLabel(/^Rare, \d+$/).getAttribute('aria-label');
  ok(rareChip === 'Rare, 1', `rare filter count dropped by one (${rareChip})`);
  ok(!(await p.getByText('Card not found').count()), 'no broken "Card not found" screen');
  await p.screenshot({ path: `${out}/x2-after-delete.png` });

  // 9. Delete while a rarity filter is active
  await p.getByLabel('Epic, 2', { exact: true }).click(); await wait(600);
  await p.getByLabel('Open The House Reverie', { exact: true }).click(); await wait(1100);
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.getByLabel('Delete Permanently', { exact: true }).click(); await wait(1600);
  ok(url() === '/collection' && await p.getByLabel('Epic, 1', { exact: true }).count() === 1, 'with Epic filter active: count updates to Epic 1');
  ok(await p.getByLabel('Open The House Reverie', { exact: true }).count() === 0 && await p.getByLabel('Open The Glass Orchard', { exact: true }).count() === 1, 'filtered grid shows the remaining epic card only');
  ok(await p.getByText('Showing all', { exact: false }).count() === 0 && await p.getByText('1 epic', { exact: true }).count() === 1, 'filter stays active with correct result count');

  // 12. Storage failure keeps the dream and shows the error; retry works
  await openFromCollection('The Door Reverie');
  await p.evaluate((k) => { window.__orig = Storage.prototype.setItem; Storage.prototype.setItem = function (key, v) { if (key === k) throw new Error('disk full'); return window.__orig.call(this, key, v); }; }, KEY);
  const beforeFail = await raw();
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.getByLabel('Delete Permanently', { exact: true }).click(); await wait(1200);
  ok(url() === '/card/104' && (await dialog()) === 1 && await p.getByText(/could not be deleted/).count() === 1, 'storage failure: stays on card, dialog shows the error');
  ok((await raw()) === beforeFail && await p.getByText('The Door Reverie').count() > 0, 'storage failure: dream intact in storage and UI');
  await p.screenshot({ path: `${out}/x3-delete-error.png` });
  await p.evaluate(() => { Storage.prototype.setItem = window.__orig; });
  await p.getByLabel('Delete Permanently', { exact: true }).click(); await wait(1600);
  ok(url() === '/collection' && !(await store()).some((d) => d.id === '104'), 'retry after failure deletes and returns to Collection');

  // 14b. Detail opened directly (no history) still lands on Collection
  await p.goto('http://localhost:8770/card/105', { waitUntil: 'networkidle' }); await wait(1200);
  await p.getByLabel('Delete dream', { exact: true }).click(); await wait(600);
  await p.getByLabel('Delete Permanently', { exact: true }).click(); await wait(1600);
  ok(url() === '/collection' && !(await store()).some((d) => d.id === '105'), 'directly opened detail: deletes and lands on Collection');

  // 10-11. Delete everything → empty state; restart keeps it empty (no samples)
  for (const d of await store()) {
    await p.goto(`http://localhost:8770/card/${d.id}`, { waitUntil: 'networkidle' }); await wait(900);
    await p.getByLabel('Delete dream', { exact: true }).click(); await wait(500);
    await p.getByLabel('Delete Permanently', { exact: true }).click(); await wait(1300);
  }
  ok((await raw()) === '[]', `final deletion persists the JSON empty array (${await raw()})`);
  ok(await p.getByText('Your garden is waiting').count() === 1, 'Collection shows the empty state');
  await p.screenshot({ path: `${out}/x4-empty.png` });
  await p.goto('http://localhost:8770/collection', { waitUntil: 'networkidle' }); await wait(1200);
  ok((await raw()) === '[]' && await p.getByText('Your garden is waiting').count() === 1, 'after restart: still empty, sample dreams do not return');
  await p.goto('http://localhost:8770/', { waitUntil: 'networkidle' }); await wait(1000);
  ok(await p.getByText('No dreams yet. Your first card is a few sentences away.').count() === 1, 'Home reflects the empty collection');

  // 15. Recording + reveal still work after deletions
  await p.goto('http://localhost:8770/record', { waitUntil: 'networkidle' }); await wait(1100);
  await p.getByText('Use a sample dream').click(); await wait(300);
  await p.getByLabel(/^Peaceful(,|$)/).click(); await p.waitForTimeout(150); // moods now start empty: choose one explicitly
  await p.getByText('Save & reveal card').click(); await wait(2600);
  const fin = await store();
  ok(url().startsWith('/reveal/') && fin.length === 1, 'new dream recorded and revealed after deleting everything');

  console.log('page errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exitCode = fails ? 1 : 0;
})();
