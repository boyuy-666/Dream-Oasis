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
  const rec = async () => (await store()).find((d) => d.id === '103');
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const dialogs = () => p.getByText('Unsaved changes', { exact: true }).count();
  const openEdit = async () => {
    await p.goto('http://localhost:8770/collection', { waitUntil: 'networkidle' }); await wait(1000);
    await p.getByLabel(/^Open /).filter({ hasText: '' }).first(); // warm
    await p.getByLabel('Open The Water Whisper', { exact: true }).click(); await wait(1000);   // id 103
    await p.getByLabel('Edit dream').click(); await wait(1000);
  };
  const editText = (t) => p.getByLabel('What happened').fill(t);

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);
  const original = await rec();

  // No changes -> exits normally, no dialog
  await openEdit();
  ok(url() === '/edit/103', 'opened Edit Dream for dream 103 from Collection → Card Detail');
  await p.getByLabel('Cancel editing').click(); await wait(900);
  ok(url() === '/card/103' && (await dialogs()) === 0, 'no changes: Cancel returns to Card Detail without a dialog');

  // 1. Discard
  await p.getByLabel('Edit dream').click(); await wait(900);
  await editText('Changed text that should be discarded.');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  ok((await dialogs()) === 1, 'unsaved changes: one Night Garden dialog shown');
  await p.screenshot({ path: `${out}/d1-dialog.png` });
  await p.getByLabel('Discard Changes').click(); await wait(1000);
  ok(url() === '/card/103', 'Discard Changes returns to Card Detail');
  ok(JSON.stringify(await rec()) === JSON.stringify(original), 'Discard leaves the stored dream and card untouched');
  // 2. Reopen -> original text
  await p.getByLabel('Edit dream').click(); await wait(900);
  ok(await p.getByLabel('What happened').inputValue() === original.text, 'reopening shows the original text');

  // 4. Keep Editing (button) and backdrop tap
  await editText('Edits I want to keep working on.');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(600);
  ok(url() === '/edit/103' && (await dialogs()) === 0, 'Keep Editing closes the dialog and stays on Edit Dream');
  ok(await p.getByLabel('What happened').inputValue() === 'Edits I want to keep working on.', 'Keep Editing preserves the edits');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await p.mouse.click(20, 30); await wait(600);
  ok(url() === '/edit/103' && (await dialogs()) === 0 && (await p.getByLabel('What happened').inputValue()) === 'Edits I want to keep working on.', 'tapping outside = Keep Editing (nothing discarded)');
  ok((await rec()).text === original.text, 'nothing persisted while still editing');

  // 3. Save via dialog
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  ok(url() === '/card/103', 'dialog Save Changes persists and returns to Card Detail');
  const saved = await rec();
  ok(saved.text === 'Edits I want to keep working on.', 'saved text persisted');
  ok(saved.id === original.id && saved.createdAt === original.createdAt && JSON.stringify(saved.card) === JSON.stringify(original.card), 'id, createdAt and card (rarity) unchanged');
  ok((await store()).length === seed.length, 'no duplicate record');

  // Save button path still works (no dialog)
  await p.getByLabel('Edit dream').click(); await wait(900);
  await p.getByLabel('Place').fill('By the stairs');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  ok(url() === '/card/103' && (await rec()).details.place === 'By the stairs' && (await dialogs()) === 0, 'Save Changes button saves and returns without a dialog');

  // Dialog Save with validation failure keeps the user editing
  await p.getByLabel('Edit dream').click(); await wait(900);
  await editText('x');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(900);
  ok(url() === '/edit/103' && (await dialogs()) === 0 && (await p.getByText(/Write a few words/).count()) === 1, 'dialog Save with invalid text stays on Edit and shows the validation error');

  // Discard after that, then confirm guard is not stuck
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await p.getByLabel('Discard Changes').click(); await wait(1000);
  ok(url() === '/card/103' && (await rec()).text === 'Edits I want to keep working on.', 'Discard after a failed save returns and keeps the last saved text');

  console.log('page errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exitCode = fails ? 1 : 0;
})();
