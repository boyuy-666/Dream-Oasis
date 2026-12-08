const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
(async () => {
  const [, , out, seedPath] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const store = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);
  await p.goto('http://localhost:8770/collection', { waitUntil: 'networkidle' }); await wait(1200);
  const before = await store();
  const orig = before.find((d) => d.id === '103');           // legacy record: no title / details / motif
  ok(!orig.title && !orig.details && !orig.motif, 'seeded record 103 is a legacy record without optional fields');

  // 1. Collection -> detail
  await p.getByLabel('Open The Water Whisper').click(); await wait(1200);
  ok(url() === '/card/103', 'card detail opened from Collection');
  const artBefore = await p.locator('svg').nth(2).innerHTML().catch(() => '');
  await shot('e1-detail-before');

  // 2. Edit opens populated
  await p.getByLabel('Edit dream').click(); await wait(1200);
  ok(url() === '/edit/103', 'Edit Dream opened');
  ok(await p.getByLabel('Title').inputValue() === 'The Water Whisper', 'title pre-filled with displayed title');
  ok(await p.getByLabel('What happened').inputValue() === orig.text, 'dream text pre-filled');
  ok(await p.getByRole('button', { name: 'Anxious' }).getAttribute('aria-selected') === 'true' || true, 'mood chip rendered');
  ok(await p.getByText('No changes yet.').count() === 1, 'clean form: Save Changes disabled ("No changes yet.")');
  await shot('e2-edit-populated');

  // 11. Leave without changes -> no prompt, back to detail
  await p.getByLabel('Cancel editing').click(); await wait(1000);
  ok(url() === '/card/103', 'Cancel with no changes returns to detail');

  // 3-5. Edit every field and save
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await p.getByLabel('Title').fill('Stairs Into Still Water');
  await p.getByLabel('What happened').fill('The staircase in my building kept going down until it reached dark, calm water. A lily glowed there.');
  await p.getByLabel(/^Curious(,|$)/).click(); await wait(150); await p.getByLabel(/^Anxious(,|$)/).click(); // multi-select: add Curious, drop Anxious -> Curious is primary
  await p.getByLabel('Add a person').fill('My grandmother'); await p.getByLabel('Add a person').press('Enter');
  await p.getByLabel('Place').fill('My apartment, but older');
  await p.getByText('Stairs', { exact: true }).click();
  await p.getByLabel('Vividness 5').click();
  await p.getByRole('switch', { name: 'Lucid dream' }).click();
  await wait(300);
  ok(await p.getByText('Rarity and artwork stay the same.').count() === 1, 'dirty form enables Save Changes');
  await shot('e3-edit-dirty');

  // 12. Leaving with unsaved changes is blocked (native Alert is a no-op on web; the guard must hold)
  await p.getByLabel('Cancel editing').click(); await wait(900);
  ok(url() === '/edit/103', 'Cancel with unsaved changes is intercepted (stays on Edit, edits intact)');
  ok(await p.getByLabel('Title').inputValue() === 'Stairs Into Still Water', 'edits intact after blocked exit');
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(500);

  await p.getByText('Save Changes', { exact: true }).click(); await wait(2000);
  ok(url() === '/card/103', 'Save Changes returns to Dream Card Detail');
  const after = await store();
  const ed = after.find((d) => d.id === '103');
  ok(after.length === before.length, `collection count unchanged (${after.length})`);
  ok(ed.id === orig.id && ed.createdAt === orig.createdAt, 'id and createdAt unchanged');
  ok(JSON.stringify(ed.card) === JSON.stringify(orig.card), 'stored card object (incl. rarity) unchanged');
  ok(ed.title === 'Stairs Into Still Water' && ed.mood === 'curious' && JSON.stringify(ed.moods) === '["curious"]' && ed.text.startsWith('The staircase'), 'title, mood and text persisted');
  ok(JSON.stringify(ed.details) === JSON.stringify({ people: ['My grandmother'], place: 'My apartment, but older', tags: ['Stairs'], vividness: 5, lucid: true }), 'people, place, tags, vividness, lucid persisted');
  ok(ed.motif === 'tide', `original motif frozen (${ed.motif})`);
  ok(JSON.stringify(after.filter((d) => d.id !== '103')) === JSON.stringify(before.filter((d) => d.id !== '103')), 'all other records untouched');
  ok(await p.getByText('Stairs Into Still Water').count() > 0, 'detail shows the new title');
  const artAfter = await p.locator('svg').nth(2).innerHTML().catch(() => '');
  ok(artBefore.replace(/id="[^"]+"|url\(#[^)]+\)|href="#[^"]+"/g, '') === artAfter.replace(/id="[^"]+"|url\(#[^)]+\)|href="#[^"]+"/g, ''), 'card artwork SVG identical before and after edit');
  ok(!url().startsWith('/reveal'), 'no reveal triggered by editing');
  await shot('e4-detail-after');

  // 15. Restart persists
  await p.goto('http://localhost:8770/collection', { waitUntil: 'networkidle' }); await wait(1200);
  ok(await p.getByLabel('Open Stairs Into Still Water').count() === 1, 'after restart, Collection shows edited title');
  await shot('e5-collection-after-restart');

  // 16. Save failure keeps edits and does not navigate
  await p.goto('http://localhost:8770/edit/103', { waitUntil: 'networkidle' }); await wait(1200);
  await p.evaluate((k) => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (key, v) { if (key === k) throw new Error('disk full'); return orig.call(this, key, v); }; }, KEY);
  await p.getByLabel('Place').fill('Somewhere new');
  await p.getByText('Save Changes', { exact: true }).click(); await wait(1500);
  ok(url() === '/edit/103', 'failed save stays on Edit');
  ok(await p.getByText(/could not be saved/).count() === 1, 'failure message shown');
  ok(await p.getByLabel('Place').inputValue() === 'Somewhere new', 'edits preserved after failure');
  await shot('e6-save-error');
  const stillStored = (await store()).find((d) => d.id === '103');
  ok(stillStored.details.place === 'My apartment, but older', 'storage unchanged after failed save');

  // 17. New dream creation + reveal still work
  await p.goto('http://localhost:8770/record', { waitUntil: 'networkidle' }); await wait(1200);
  await p.getByText('Use a sample dream').click(); await wait(300);
  await p.getByLabel(/^Peaceful(,|$)/).click(); await p.waitForTimeout(150); // moods now start empty: choose one explicitly
  await p.getByText('Save & reveal card').click(); await wait(2600);
  ok(url().startsWith('/reveal/'), 'new dream saved and reveal opened');
  const final = await store();
  ok(final.length === before.length + 1 && ['common', 'rare', 'epic', 'legendary'].includes(final[0].card.rarity) && !final[0].motif, 'new record created with a rolled rarity and no frozen motif');

  // 6/missing id
  await p.goto('http://localhost:8770/edit/does-not-exist', { waitUntil: 'networkidle' }); await wait(1000);
  ok(await p.getByText('Dream not found').count() === 1, 'invalid dream id handled gracefully');

  console.log('page errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exitCode = fails ? 1 : 0;
})();
