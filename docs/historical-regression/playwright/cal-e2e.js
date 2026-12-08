const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
(async () => {
  const [, , out, seedPath] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-11-17T10:00:00-08:00'));
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const all = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  const rec = async (id) => (await all()).find((d) => d.id === id);
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const go = async (path) => { await p.goto('http://localhost:8770' + path, { waitUntil: 'networkidle' }); await wait(1100); };
  const reseed = async (data) => { await p.goto('http://localhost:8770/'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, data]); };
  const label = (l) => p.getByLabel(l, { exact: true });
  const chipText = () => p.getByLabel(/^Dream date: /).innerText();
  const editViaCard = async (id) => { await go('/card/' + id); await label('Edit dream').click(); await wait(1000); };
  const disabled = async (l) => (await label(l).getAttribute('aria-disabled')) === 'true';
  const picker = () => p.getByText('When did you dream?', { exact: true }).count();

  await reseed(seed);

  // ---------- Record + date picker ----------
  await go('/record');
  ok(await chipText() === 'Yesterday · Nov 16', `new Quick Record defaults to yesterday (${await chipText()})`);
  await p.getByText('Detailed record', { exact: true }).click(); await wait(400);
  ok(await chipText() === 'Yesterday · Nov 16', 'Detailed Record shows the same default date');
  await p.getByLabel(/^Dream date: /).click(); await wait(600);
  ok(await picker() === 1, 'chip opens the Night Garden date picker');
  ok(await disabled('Wednesday, November 18, 2026') && await disabled('Next month'), 'future dates and next month are disabled');
  await p.screenshot({ path: `${out}/c1-picker.png` });
  await label('Tuesday, November 3, 2026').click(); await wait(200);
  await p.getByRole('button', { name: 'Cancel', exact: true }).last().click(); await wait(500);
  ok(await picker() === 0 && await chipText() === 'Yesterday · Nov 16', 'Cancel keeps the committed date');
  await p.getByLabel(/^Dream date: /).click(); await wait(500);
  ok(await p.getByText('Monday, November 16', { exact: true }).count() === 1, 'reopening restores the committed selection (draft reset)');
  await p.getByRole('button', { name: 'Today', exact: true }).click(); await wait(200);
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(500);
  ok(await chipText() === 'Today · Nov 17', 'Today shortcut + Confirm Date updates the form');
  await p.getByText('Quick record', { exact: true }).click(); await wait(400);
  ok(await chipText() === 'Today · Nov 17', 'switching Detailed → Quick preserves the selected date');
  await p.getByLabel(/^Dream date: /).click(); await wait(500);
  await p.getByRole('button', { name: 'Yesterday', exact: true }).click(); await wait(200);
  ok(await p.getByText('Monday, November 16', { exact: true }).count() === 1, 'Yesterday shortcut selects Nov 16');
  await label('Previous month').click(); await wait(300);
  await label('Tuesday, October 20, 2026').click(); await wait(200);
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(500);
  ok(await chipText() === 'Oct 20, 2026', 'historical date selected from previous month');
  await p.getByText('Use a sample dream').click(); await wait(300);
  const countBefore = (await all()).length;
  await p.getByLabel(/^Peaceful(,|$)/).click(); await p.waitForTimeout(150); // moods now start empty: choose one explicitly
  await p.getByText('Save & reveal card').click(); await wait(2600);
  let list = await all();
  ok(url().startsWith('/reveal/') && list.length === countBefore + 1, 'saving opens the card reveal; exactly one new dream');
  ok(list[0].dreamDate === '2026-10-20' && ['common', 'rare', 'epic', 'legendary'].includes(list[0].card.rarity), `new dream persisted with dreamDate ${list[0].dreamDate} and one rolled rarity`);
  const firstNew = list[0];
  await go('/record');
  ok(await chipText() === 'Yesterday · Nov 16', 'next new dream starts from yesterday again');

  // Midnight crossing must not move an in-progress selection
  await p.getByLabel(/^Dream date: /).click(); await wait(500);
  await p.getByRole('button', { name: 'Yesterday', exact: true }).click();
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(400);
  await p.getByLabel('Your dream').fill('A dream written just before midnight about a quiet river.');
  await p.clock.setFixedTime(new Date('2026-11-18T00:00:30-08:00')); await wait(300);
  await p.getByLabel(/^Peaceful(,|$)/).click(); await p.waitForTimeout(150); // moods now start empty: choose one explicitly
  await p.getByText('Save & reveal card').click(); await wait(2600);
  list = await all();
  ok(list[0].dreamDate === '2026-11-16' && list[0].text.startsWith('A dream written just before midnight'), `crossing midnight keeps the chosen date (${list[0].dreamDate})`);
  await p.clock.setFixedTime(new Date('2026-11-17T10:00:00-08:00'));
  ok((await rec(firstNew.id)).card.rarity === firstNew.card.rarity, 'earlier dream rarity unchanged (rolled once)');

  // ---------- Edit Dream ----------
  await reseed(seed);
  await go('/edit/c1');
  ok(await p.getByLabel('Dreamed on November 12, 2026').count() === 1, 'legacy record shows createdAt fallback date (Nov 12)');
  await go('/edit/c4');
  ok(await p.getByLabel('Dreamed on November 14, 2026').count() === 1, '11:30 PM local record falls back to its local day (Nov 14), not UTC Nov 15');
  await go('/edit/c3');
  ok(await p.getByLabel('Dreamed on November 10, 2026').count() === 1, 'stored dreamDate loads (Nov 10)');
  await editViaCard('c1');
  await p.getByRole('button', { name: 'Dreamed on November 12, 2026', exact: true }).click(); await wait(500);
  await label('Wednesday, November 11, 2026').click();
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(400);
  ok(await p.getByText('Rarity and artwork stay the same.').count() === 1, 'date change counts as an unsaved edit');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  ok(await p.getByText('Unsaved changes', { exact: true }).count() === 1, 'leaving after a date change shows the Unsaved Changes dialog');
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(400);
  ok(await p.getByRole('button', { name: 'Dreamed on November 11, 2026', exact: true }).count() === 1, 'Keep Editing keeps the draft date');
  await p.getByLabel('Cancel editing').click(); await wait(700);
  await label('Discard Changes').click(); await wait(900);
  const c1 = await rec('c1');
  ok(!('dreamDate' in c1) && JSON.stringify(c1) === JSON.stringify(seed.find((d) => d.id === 'c1')), 'Discard keeps the stored record untouched (no dreamDate added)');
  await editViaCard('c1');
  await p.getByRole('button', { name: 'Dreamed on November 12, 2026', exact: true }).click(); await wait(500);
  await label('Wednesday, November 11, 2026').click();
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(400);
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  const c1b = await rec('c1'); const o1 = seed.find((d) => d.id === 'c1');
  ok(c1b.dreamDate === '2026-11-11' && c1b.id === o1.id && c1b.createdAt === o1.createdAt && JSON.stringify(c1b.card) === JSON.stringify(o1.card), 'Save Changes persists the date; id, createdAt, card/rarity unchanged');
  ok(typeof c1b.motif === 'string', `artwork frozen on edit (${c1b.motif})`);
  await editViaCard('c4');
  await p.getByLabel('Place').fill('A clearing');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).click(); await wait(1500);
  ok(!('dreamDate' in (await rec('c4'))), 'editing other fields does not write dreamDate to a legacy record');

  // ---------- Calendar ----------
  await go('/collection');
  ok(await label('Open Dream Calendar').count() === 1, 'Collection shows the calendar button');
  await p.screenshot({ path: `${out}/c2-collection-header.png` });
  await label('Open Dream Calendar').click(); await wait(1100);
  ok(url() === '/calendar' && await p.getByText('Dream Calendar', { exact: true }).count() === 1, 'calendar button opens Dream Calendar');
  ok(await p.getByText('November 2026', { exact: true }).count() === 1 && await p.getByText('Tuesday, November 17', { exact: true }).count() === 1, 'defaults to current month and today');
  const box = async (l) => label(l).boundingBox();
  const su = await p.getByText('Su', { exact: true }).boundingBox(); const mo = await p.getByText('Mo', { exact: true }).boundingBox();
  const nov1 = await box('Sunday, November 1, 2026, no dreams'); const nov2 = await box('Monday, November 2, 2026, no dreams');
  ok(Math.abs((nov1.x + nov1.width / 2) - (su.x + su.width / 2)) < 4 && Math.abs((nov2.x + nov2.width / 2) - (mo.x + mo.width / 2)) < 4, 'Nov 1 sits under Sunday, Nov 2 under Monday (Monday-first)');
  const nov30 = await box('Monday, November 30, 2026, no dreams'); const nov23 = await box('Monday, November 23, 2026, no dreams');
  ok(nov30.y > nov23.y + 20 && Math.abs(nov30.x - nov2.x) < 2, 'November 2026 renders a sixth row (Nov 30)');
  ok(await disabled('Wednesday, November 18, 2026, no dreams') && await disabled('Next month'), 'future days and future months disabled');
  ok(await label('Tuesday, November 10, 2026, 2 dreams').count() === 1 && await label('Wednesday, November 11, 2026, 1 dream').count() === 1 && await label('Saturday, November 14, 2026, 1 dream').count() === 1, 'counts: Nov 10 = 2, edited dream moved to Nov 11, late-night legacy on Nov 14');
  ok(await label('Thursday, November 12, 2026, no dreams').count() === 1, 'edited dream left its old day (Nov 12 now empty)');
  await p.screenshot({ path: `${out}/c3-calendar.png` });
  await label('Thursday, November 12, 2026, no dreams').click(); await wait(400);
  ok(await p.getByText('No dreams recorded on this day.', { exact: true }).count() === 1, 'empty day shows the empty state');
  await label('Tuesday, November 10, 2026, 2 dreams').click(); await wait(400);
  const rows = await p.getByLabel(/, (common|rare|epic|legendary) card$/).allInnerTexts();
  ok(rows.length === 2 && rows[0].includes('The Moth Choir') && rows[1].includes('The Glass Orchard'), 'selected day lists both dreams, newest recorded first');
  await p.screenshot({ path: `${out}/c4-calendar-day.png` });
  await label('The Moth Choir, rare card').click(); await wait(1100);
  ok(url() === '/card/c3' && await p.getByLabel('Dreamed on November 10, 2026').count() === 1, 'tapping opens Card Detail showing "Dreamed on November 10, 2026"');
  ok(await p.getByText(/^Recorded 17 Nov 2026/).count() === 1, 'creation time shown separately as "Recorded …"');
  await p.screenshot({ path: `${out}/c5-card-detail.png` });
  await label('Close').click(); await wait(900);
  ok(url() === '/calendar' && await p.getByText('Tuesday, November 10', { exact: true }).count() === 1, 'back from Card Detail returns to Calendar with Nov 10 still selected');
  // delete from calendar flow
  await label('The Glass Orchard, epic card').click(); await wait(1000);
  await label('Delete dream').click(); await wait(500);
  await label('Delete Permanently').click(); await wait(1500);
  ok(url() === '/calendar' && await label('Tuesday, November 10, 2026, 1 dream').count() === 1, 'deleting from Calendar returns to Calendar; Nov 10 count drops to 1');
  // month navigation across years + leap day
  for (let i = 0; i < 11; i++) { await label('Previous month').click(); }
  await wait(300);
  ok(await p.getByText('December 2025', { exact: true }).count() === 1 && await label('Wednesday, December 31, 2025, 1 dream').count() === 1, 'navigates back across the year to December 2025 (Dec 31 has 1 dream)');
  await label('Next month').click(); await wait(200);
  ok(await p.getByText('January 2026', { exact: true }).count() === 1, 'December → January navigation');
  for (let i = 0; i < 23; i++) { await label('Previous month').click(); }
  await wait(300);
  ok(await p.getByText('February 2024', { exact: true }).count() === 1 && await label('Thursday, February 29, 2024, 1 dream').count() === 1, 'leap day Feb 29, 2024 shows its dream');
  await label('Back to Collection').click(); await wait(1000);
  ok(url() === '/collection', 'back from Calendar returns to Collection');
  ok(await p.getByLabel('Open The Glass Orchard').count() === 0 && (await all()).length === seed.length - 1, 'Collection reflects deletion; no duplicate records');

  // restart persistence
  await go('/calendar');
  ok(await label('Tuesday, November 10, 2026, 1 dream').count() === 1 && await label('Wednesday, November 11, 2026, 1 dream').count() === 1, 'after restart: dates and counts persist');
  // direct route access + empty collection
  await reseed([]);
  await go('/calendar');
  ok(await p.getByText('No dreams recorded yet.', { exact: true }).count() === 1 && await p.getByText('No dreams recorded on this day.', { exact: true }).count() === 1, 'empty collection: friendly empty calendar, no sample data');
  ok((await p.evaluate((k) => localStorage.getItem(k), KEY)) === '[]', 'storage still empty (nothing seeded)');
  await label('Back to Collection').click(); await wait(1000);
  ok(url() === '/collection', 'direct /calendar access: back goes to Collection');
  console.log('page errors:', JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exitCode = fails ? 1 : 0;
})();
