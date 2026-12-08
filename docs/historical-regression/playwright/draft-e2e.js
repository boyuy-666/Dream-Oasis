const { chromium } = require('playwright');
const KEY = 'dream-oasis:dreams:v1';
const DKEY = 'dream-oasis:new-dream-draft:v1';
(async () => {
  const [, , out, seedPath] = process.argv;
  const seed = require(seedPath);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const dreams = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  const stored = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), DKEY) || 'null');
  const go = async (path) => { await p.goto('http://localhost:8770' + path, { waitUntil: 'networkidle' }); await wait(1100); };
  const label = (l) => p.getByLabel(l, { exact: true });
  const text = (t) => p.getByText(t, { exact: true });
  const count = (t) => text(t).count();
  const mood = (name) => p.getByLabel(new RegExp(`^${name}(, (primary feeling|feeling \\d))?$`));
  const summary = async () => (await p.getByLabel(/^Selected feelings:/).getAttribute('aria-label')).replace('Selected feelings: ', '');
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const recovery = () => count('Your dream is still here');
  const leaveDialog = () => count('Leave this dream?');
  const dreamBox = () => p.getByLabel(/^(Your dream|What happened)$/);
  const openRecordFromGarden = async () => { await text('Record a dream').click(); await wait(1000); };
  const fail = async (method, key, on) => p.evaluate(([m, k, o]) => {
    window.__orig = window.__orig || { setItem: Storage.prototype.setItem, removeItem: Storage.prototype.removeItem };
    Storage.prototype[m] = o ? function (kk, ...r) { if (kk === k) throw new Error('injected ' + m); return window.__orig[m].call(this, kk, ...r); } : window.__orig[m];
  }, [method, key, on]);
  const goBackground = () => p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const goForeground = () => p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);
  const seedDreams = await (async () => { await go('/'); return dreams(); })();

  // ---------- A. auto-save basics ----------
  await go('/record');
  ok(await recovery() === 0 && await stored() === null, 'A1 no draft: Record opens straight to a blank form');
  ok(await count('Saving draft…') + await count('Draft saved') === 0, 'A2 no status on a blank form');
  await text('Detailed record').click(); await wait(300); await text('Quick record').click(); await wait(1500);
  ok(await stored() === null, 'A3 switching Quick/Detailed alone creates no draft');
  await dreamBox().fill('A heron walked the hallway');
  await wait(150);
  ok(await count('Saving draft…') === 1, 'A4 "Saving draft…" while the write is pending');
  ok(await stored() === null, 'A5 nothing written before the ~1s debounce');
  await wait(1400);
  let d = await stored();
  ok(d && d.version === 1 && d.text === 'A heron walked the hallway' && eq(d.moods, []) && d.mode === 'quick' && await count('Draft saved') === 1, 'A6 "Draft saved" after storage confirms; zero moods allowed in a draft');
  await dreamBox().fill(''); await wait(1500);
  ok(await stored() === null && await count('Draft saved') === 0, 'A7 clearing back to blank removes the stored draft');

  // ---------- B. full state, exit dialog, recovery ----------
  await text('Detailed record').click(); await wait(300);
  await label('Title').fill('Heron Hall');
  await dreamBox().fill('A heron walked the hallway of my old school, leaving wet prints.');
  await label('Add a person').fill('Ann'); await label('Add person').click(); await wait(100);
  await label('Add a person').fill('Bob');                       // unconfirmed
  await label('Place').fill('Old school');
  await label('Water').click();
  await label('Add your own').fill('Moth'); await label('Add your own').press('Enter'); await wait(100);
  await label('Add your own').fill('Fog');                       // unconfirmed
  await label('Vividness 5').click();
  await label('Lucid dream').click();
  await mood('Loved').click().catch(async () => { await label('More feelings').click(); await wait(200); await mood('Loved').click(); });
  if (!(await summary()).includes('Loved')) { await label('More feelings').click(); await wait(200); await mood('Loved').click(); }
  await mood('Eerie').count() || (await label('More feelings').click(), await wait(200));
  await mood('Eerie').click(); await wait(100);
  await p.getByLabel(/^Dream date: /).click(); await wait(600);
  await p.getByLabel(/^Saturday, November 14, 2026/).click(); await wait(150);
  await p.getByRole('button', { name: 'Confirm Date', exact: true }).click(); await wait(400);
  await text('Quick record').click(); await wait(1600);
  d = await stored();
  ok(d && d.mode === 'quick' && d.title === 'Heron Hall' && eq(d.moods, ['loved', 'eerie']) && d.dreamDate === '2026-11-14' && d.dateTouched === true, 'B1 draft keeps view, title, ordered moods and chosen date');
  ok(d && eq(d.people, ['Ann']) && d.personDraft === 'Bob' && d.place === 'Old school' && eq(d.tags, ['Water', 'Moth']) && eq(d.customTags, ['Moth']) && d.tagDraft === 'Fog' && d.vividness === 5 && d.lucid === true, 'B2 Detailed values (incl. unconfirmed People/Tags) kept while Quick is active');
  await text('Cancel').click(); await wait(600);
  ok(await leaveDialog() === 1, 'B3 Cancel with an unfinished dream shows "Leave this dream?"');
  await p.screenshot({ path: `${out}/d1-leave.png` });
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(400);
  ok(await leaveDialog() === 0 && url() === '/record' && await dreamBox().inputValue() === 'A heron walked the hallway of my old school, leaving wet prints.', 'B4 Keep Editing returns to the unchanged form');
  await text('Cancel').click(); await wait(600);
  await p.mouse.click(10, 10); await wait(500);
  ok(await leaveDialog() === 0 && url() === '/record', 'B5 backdrop tap = Keep Editing (nothing discarded)');
  await text('Cancel').click(); await wait(600);
  const beforeKeep = (await stored()).updatedAt;
  await p.getByRole('button', { name: 'Keep Draft & Exit', exact: true }).click(); await wait(900);
  d = await stored();
  ok(url() === '/' && d && d.title === 'Heron Hall' && d.updatedAt >= beforeKeep, 'B6 Keep Draft & Exit writes the draft, then returns to Garden');
  ok(eq(await dreams(), seedDreams), 'B7 a draft never becomes a Dream (Collection / Calendar untouched)');
  await openRecordFromGarden();
  ok(await recovery() === 1 && await count('Heron Hall') === 1 && await p.getByText(/Last saved .* · Quick record/).count() === 1, 'B8 re-entering Record shows the recovery dialog with title, time and view');
  await p.screenshot({ path: `${out}/d2-recovery.png` });
  await p.getByRole('button', { name: 'Not Now', exact: true }).click(); await wait(800);
  ok(url() === '/' && (await stored()) && (await stored()).title === 'Heron Hall', 'B9 Not Now leaves Record and keeps the draft');
  await p.reload({ waitUntil: 'networkidle' }); await wait(1200);
  await openRecordFromGarden();
  ok(await recovery() === 1, 'B10 after an app restart the draft is offered again');
  const keptAt = (await stored()).updatedAt;
  await p.getByRole('button', { name: 'Continue Dream', exact: true }).click(); await wait(1500);
  ok((await stored()).updatedAt === keptAt, 'B16 restoring does not rewrite the draft');
  ok(await recovery() === 0 && await dreamBox().inputValue() === 'A heron walked the hallway of my old school, leaving wet prints.' && await label('Title').inputValue() === 'Heron Hall', 'B11 Continue restores text and title in the saved Quick view');
  ok(await summary() === 'Loved (primary), Eerie' && await p.getByLabel(/^Dream date: /).getAttribute('aria-label') === 'Dream date: Nov 14, 2026', `B12 ordered moods and exact date restored (${await p.getByLabel(/^Dream date: /).getAttribute('aria-label')})`);
  await text('Detailed record').click(); await wait(300);
  ok(await label('Remove Ann').count() === 1 && await label('Add a person').inputValue() === 'Bob' && await label('Place').inputValue() === 'Old school', 'B13 People (and unconfirmed input) and place restored');
  ok(await label('Add your own').inputValue() === 'Fog' && await label('Moth').count() === 1, 'B14 tags, custom tag and unconfirmed tag restored (vividness 5 verified in C6)');
  ok(await label('Lucid dream').isChecked(), 'B15 lucid restored');
  await text('Quick record').click(); await wait(1500);
  ok((await stored()).mode === 'quick', 'B17 view changes are saved with the draft');

  // ---------- C. permanent save failure, then success + finalize ----------
  await fail('setItem', KEY, true);
  await text('Save & reveal card').click(); await wait(2200);
  ok(url() === '/record' && await p.getByText(/Your dream couldn't be saved yet/).count() === 1 && await count('Saved to your journal') === 0, 'C1 permanent write failure: retryable error, no reveal, no "Saved to your journal"');
  ok(eq(await dreams(), seedDreams) && (await stored()) && (await stored()).title === 'Heron Hall', 'C2 no dream created; draft intact');
  ok(await dreamBox().inputValue() !== '', 'C3 form intact');
  await fail('setItem', KEY, false);
  await text('Save & reveal card').click(); await wait(2600);
  let all = await dreams();
  const added = all.filter((x) => !seedDreams.some((s) => s.id === x.id));
  const nd = added[0];
  ok(added.length === 1 && url().startsWith('/reveal/'), 'C4 retry creates exactly one dream and opens the reveal');
  ok(nd && nd.draftId && eq(nd.moods, ['loved', 'eerie']) && nd.dreamDate === '2026-11-14' && nd.title === 'Heron Hall', 'C5 saved with draftId, ordered moods, chosen date, title');
  ok(nd && nd.details && eq(nd.details.people, ['Ann', 'Bob']) && eq(nd.details.tags, ['Water', 'Moth', 'Fog']) && nd.details.place === 'Old school' && nd.details.vividness === 5 && nd.details.lucid === true, 'C6 details kept from the Quick view, unconfirmed People/Tags committed');
  ok(await stored() === null, 'C7 draft finalized (removed) after the dream was stored');
  const rarity = nd.card.rarity;
  await go('/'); await openRecordFromGarden();
  ok(await recovery() === 0 && await dreamBox().inputValue() === '' && await summary() === 'none yet', 'C8 next visit: no recovery prompt, fresh blank form');

  // ---------- D. discard paths ----------
  await dreamBox().fill('A quick thought to throw away'); await wait(1400);
  ok((await stored()) !== null, 'D1 draft stored');
  await text('Cancel').click(); await wait(500);
  await label('Discard Draft').click(); await wait(800);
  ok(url() === '/' && await stored() === null, 'D2 Discard Draft removes the draft and returns to Garden');
  await openRecordFromGarden();
  await dreamBox().fill('Typed then discarded before the debounce');
  await text('Cancel').click(); await wait(300);
  await label('Discard Draft').click(); await wait(2000);
  ok(url() === '/' && await stored() === null, 'D3 a pending auto-save cannot recreate a discarded draft');
  await openRecordFromGarden();
  ok(await recovery() === 0 && await dreamBox().inputValue() === '', 'D4 Record starts fresh after discard');
  await dreamBox().fill('Keep me for the recovery discard'); await wait(1400);
  await text('Cancel').click(); await wait(500);
  await p.getByRole('button', { name: 'Keep Draft & Exit', exact: true }).click(); await wait(800);
  await openRecordFromGarden();
  await label('Discard Draft').click(); await wait(800);
  ok(await recovery() === 0 && url() === '/record' && await dreamBox().inputValue() === '' && await stored() === null, 'D5 recovery Discard Draft removes it and opens a blank form');
  ok((await dreams()).length === seedDreams.length + 1, 'D6 permanent dreams unaffected by discards');

  // ---------- E. draft write failure ----------
  await fail('setItem', DKEY, true);
  await dreamBox().fill('Storage is having a bad night'); await wait(1500);
  ok(await count("Couldn't save draft") === 1, 'E1 failed auto-save shows "Couldn\'t save draft"');
  await text('Cancel').click(); await wait(500);
  await p.getByRole('button', { name: 'Keep Draft & Exit', exact: true }).click(); await wait(800);
  ok(url() === '/record' && await leaveDialog() === 1 && await p.getByText(/Couldn't save your draft/).count() === 1, 'E2 Keep Draft & Exit failure: stays on the dialog with a retryable error');
  ok(await dreamBox().inputValue() === 'Storage is having a bad night', 'E3 content preserved');
  await p.screenshot({ path: `${out}/d3-keep-failed.png` });
  await fail('setItem', DKEY, false);
  await p.getByRole('button', { name: 'Keep Draft & Exit', exact: true }).click(); await wait(800);
  ok(url() === '/' && (await stored()).text === 'Storage is having a bad night', 'E4 retry succeeds, then leaves');
  await openRecordFromGarden();
  await p.getByRole('button', { name: 'Continue Dream', exact: true }).click(); await wait(500);

  // ---------- F. background flush ----------
  await dreamBox().fill('Storage is having a bad night, then a moth arrived');
  await goBackground(); await wait(250);
  ok((await stored()).text === 'Storage is having a bad night, then a moth arrived', 'F1 going to the background writes immediately (before the debounce)');
  await goForeground(); await wait(200);
  ok(await recovery() === 0 && url() === '/record', 'F2 returning from the background does not show the recovery dialog');

  // ---------- G. interrupted cleanup ----------
  await mood('Peaceful').click(); await wait(1400);
  const draftIdG = (await stored()).draftId;
  await fail('removeItem', DKEY, true);
  await text('Save & reveal card').click(); await wait(2600);
  all = await dreams();
  const gDream = all.find((x) => x.draftId === draftIdG);
  ok(gDream && url().startsWith('/reveal/') && (await stored()) && (await stored()).draftId === draftIdG, 'G1 dream committed even though draft cleanup failed (stale draft remains)');
  await fail('removeItem', DKEY, false);
  await go('/'); await openRecordFromGarden();
  ok(await recovery() === 0 && await stored() === null, 'G2 stale committed draft reconciled silently: no recovery prompt, removed');
  all = await dreams();
  ok(all.filter((x) => x.draftId === draftIdG).length === 1 && all.length === seedDreams.length + 2, 'G3 no duplicate dream');
  ok(all.find((x) => x.id === nd.id).card.rarity === rarity && all.find((x) => x.id === gDream.id).card.rarity === gDream.card.rarity, 'G4 rarity of committed cards unchanged');

  // ---------- H. corrupt draft ----------
  await p.evaluate((k) => localStorage.setItem(k, '{"version":1,"draftId":'), DKEY);
  await go('/'); await openRecordFromGarden();
  ok(await recovery() === 0 && await p.evaluate(() => localStorage.getItem('dream-oasis:new-dream-draft:unreadable')) === '{"version":1,"draftId":', 'H1 corrupt draft is not restored and is set aside, not destroyed');

  // ---------- I. zero moods cannot be saved ----------
  await dreamBox().fill('No feeling chosen yet'); await wait(1300);
  await text('Save & reveal card').click(); await wait(1200);
  ok(url() === '/record' && (await dreams()).length === seedDreams.length + 2 && (await stored()).text === 'No feeling chosen yet', 'I1 zero moods: not saved as a dream, draft kept');

  // ---------- J. other screens ----------
  await go('/collection'); ok(await p.getByLabel('Open Dream Calendar').count() === 1, 'J1 Collection renders');
  await go('/calendar'); ok(await count('Dream Calendar') === 1, 'J2 Calendar renders');
  ok(errs.length === 0, 'J3 no page errors ' + JSON.stringify(errs));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
