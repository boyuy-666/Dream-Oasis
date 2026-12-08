const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
(async () => {
  const [, , out, seedPath] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const rec = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY)).find((d) => d.id === '101');
  const count = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY)).length;
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const dialogs = () => p.getByText('Unsaved changes', { exact: true }).count();
  const person = () => p.getByLabel('Add a person');
  const tag = () => p.getByLabel('Add your own');
  const edit = async () => { await p.goto('http://localhost:8770/card/101', { waitUntil: 'networkidle' }); await wait(1000); await p.getByLabel('Edit dream').click(); await wait(1000); };
  const cancel = async () => { await p.getByLabel('Cancel editing').click(); await wait(800); };

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);
  const original = await rec();
  ok(JSON.stringify(original.details.people) === '["My sister"]' && JSON.stringify(original.details.tags) === '["Garden","Light"]', 'record 101 starts with people [My sister], tags [Garden, Light]');

  // Whitespace-only drafts are not changes
  await edit();
  await person().fill('   '); await tag().fill('  ');
  ok(await p.getByText('No changes yet.').count() === 1, 'whitespace-only drafts do not mark the form dirty');
  await cancel();
  ok(url() === '/card/101' && (await dialogs()) === 0, 'whitespace-only drafts: Cancel exits without a dialog');

  // Draft-only change triggers the guard; Keep Editing keeps drafts; Discard drops them
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await person().fill('Mira'); await tag().fill('lanterns');
  ok(await p.getByText('Rarity and artwork stay the same.').count() === 1, 'unconfirmed People/Tags drafts enable Save Changes');
  await cancel();
  ok((await dialogs()) === 1, 'Cancel with only draft inputs shows the unsaved-changes dialog');
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(600);
  ok(url() === '/edit/101' && (await person().inputValue()) === 'Mira' && (await tag().inputValue()) === 'lanterns', 'Keep Editing keeps both drafts');
  await cancel();
  await p.getByLabel('Discard Changes').click(); await wait(1000);
  ok(url() === '/card/101' && JSON.stringify(await rec()) === JSON.stringify(original), 'Discard drops drafts; stored dream unchanged');

  // Save with unconfirmed drafts (trimmed) commits them; existing entries preserved
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await person().fill('  Mira  '); await tag().fill('  dream journal ');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  let r = await rec();
  ok(url() === '/card/101', 'Save Changes with pending drafts returns to Card Detail');
  ok(JSON.stringify(r.details.people) === '["My sister","Mira"]', `pending person committed and trimmed; existing kept (${JSON.stringify(r.details.people)})`);
  ok(JSON.stringify(r.details.tags) === '["Garden","Light","dream journal"]', `pending tag committed and trimmed; existing kept (${JSON.stringify(r.details.tags)})`);

  // Save through the dialog also commits drafts
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await tag().fill('water');
  await cancel();
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  r = await rec();
  ok(url() === '/card/101' && JSON.stringify(r.details.tags) === '["Garden","Light","dream journal","Water"]', `dialog Save commits draft; "water" reuses suggested label "Water" (${JSON.stringify(r.details.tags)})`);

  // Duplicates are ignored (case-insensitive)
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await person().fill('my sister'); await tag().fill('LIGHT');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  r = await rec();
  ok(JSON.stringify(r.details.people) === '["My sister","Mira"]' && JSON.stringify(r.details.tags) === '["Garden","Light","dream journal","Water"]', 'case-insensitive duplicates are not added');

  // Trailing comma / typed commas commit full names (no stale truncation)
  await p.getByLabel('Edit dream').click(); await wait(1000);
  await person().click(); await p.keyboard.type('Ana, Ben,', { delay: 30 }); await wait(400);
  ok(await person().inputValue() === '', 'typing a trailing comma clears the draft');
  ok(await p.getByLabel('Remove Ana').count() === 1 && await p.getByLabel('Remove Ben').count() === 1 && await p.getByLabel('Remove An', { exact: true }).count() === 0, 'comma-confirmed names are complete (Ana, Ben — no truncated "An")');
  await person().fill('Cleo'); await person().press('Enter'); await wait(300);
  ok(await p.getByLabel('Remove Cleo').count() === 1 && (await person().inputValue()) === '', 'Return confirms a person');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  r = await rec();
  ok(JSON.stringify(r.details.people) === '["My sister","Mira","Ana","Ben","Cleo"]', `people saved in order (${JSON.stringify(r.details.people)})`);

  // Identity, card, artwork motif and count preserved
  ok(r.id === original.id && r.createdAt === original.createdAt && JSON.stringify(r.card) === JSON.stringify(original.card), 'id, createdAt, card and rarity unchanged');
  ok(typeof r.motif === 'string' && r.motif.length > 0, `artwork motif frozen (${r.motif})`);
  ok((await count()) === seed.length, 'no duplicate dream records');

  console.log('page errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exitCode = fails ? 1 : 0;
})();
