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
  const all = async () => JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  const rec = async (id) => (await all()).find((d) => d.id === id);
  const wait = (ms) => p.waitForTimeout(ms);
  const url = () => new URL(p.url()).pathname;
  const go = async (path) => { await p.goto('http://localhost:8770' + path, { waitUntil: 'networkidle' }); await wait(1100); };
  const label = (l) => p.getByLabel(l, { exact: true });
  const mood = (name) => p.getByLabel(new RegExp(`^${name}(, (primary feeling|feeling \\d))?$`));
  const tap = async (name) => { await mood(name).click(); await wait(150); };
  const summary = async () => (await p.getByLabel(/^Selected feelings:/).getAttribute('aria-label')).replace('Selected feelings: ', '');
  const visible = async (name) => (await mood(name).count()) === 1;
  const count = (t) => p.getByText(t, { exact: true }).count();
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ERR = 'Choose at least one feeling before saving your dream.';
  const TEXT_ERR = 'Write a few words so your card has something to grow from.';
  const box = async (loc) => (await loc.boundingBox());

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);

  // ---------- Record: empty start ----------
  await go('/record');
  ok(await count('How did it feel?') === 1 && await count('Select up to 3') === 1, 'R1 heading + helper shown');
  ok(await summary() === 'none yet' && await count('No feelings selected yet') === 1, 'R2 Quick Record starts with zero moods (empty state)');
  ok(await count('Primary') === 0 && await label('Peaceful').count() === 1, 'R3 Peaceful not preselected, no Primary shown');
  ok(eq(await Promise.all(['Peaceful', 'Joyful', 'Curious', 'Anxious', 'Scared'].map(visible)), Array(5).fill(true)) && !(await visible('Eerie')), 'R4 visible five: Peaceful Joyful Curious Anxious Scared; Eerie hidden');
  await p.getByText('Detailed record', { exact: true }).click(); await wait(400);
  ok(await summary() === 'none yet', 'R5 Detailed Record also starts with zero moods');
  await p.getByText('Quick record', { exact: true }).click(); await wait(400);
  await p.screenshot({ path: `${out}/r1-empty.png` });

  // ---------- Save blocked ----------
  const before = await all();
  await p.getByText('Save & reveal card').click(); await wait(1600);
  ok(await count(ERR) === 1 && await count(TEXT_ERR) === 1, 'R6 empty text + no mood: both validation messages shown');
  await p.getByLabel('Your dream').fill('A lighthouse kept blinking my name across a field of wheat.');
  await wait(200);
  ok(await count(TEXT_ERR) === 0 && await count(ERR) === 1, 'R7 text error clears independently; mood error stays');
  await p.getByText('Save & reveal card').click(); await wait(2000);
  ok(url() === '/record' && eq(await all(), before), 'R8 zero moods: no dream, no card, no rarity roll, no navigation');
  const head = await box(p.getByText('How did it feel?', { exact: true }));
  const err = await box(p.getByText(ERR, { exact: true }));
  const peace = await box(label('Peaceful'));
  ok(err && head && err.y > peace.y && err.y - head.y < 260, `R9 error sits under the selector (heading y=${head && Math.round(head.y)}, error y=${err && Math.round(err.y)})`);
  ok(await p.getByRole('alert').filter({ hasText: ERR }).count() === 1, 'R10 error exposed as an accessibility alert');
  ok(err && err.y > 0 && err.y < 760, 'R11 error scrolled into view above the save bar');
  await p.screenshot({ path: `${out}/r2-error.png` });
  await tap('Scared');
  ok(await count(ERR) === 0 && await summary() === 'Scared (primary)', 'R12 selecting a mood clears the error; first becomes primary');
  await tap('Scared');
  ok(await summary() === 'none yet' && await count('No feelings selected yet') === 1, 'R13 deselecting the last mood returns to the empty state');

  // ---------- Multi-select rules ----------
  await tap('Joyful');
  await label('More feelings').click(); await wait(250);
  ok(eq(await Promise.all(['Eerie', 'Sad', 'Excited', 'Confused', 'Angry', 'Nostalgic', 'Relieved', 'Lonely', 'Helpless', 'Embarrassed', 'Loved', 'Overwhelmed', 'Guilty'].map(visible)), Array(13).fill(true)), 'R14 More shows the 13 extra moods');
  ok(await p.getByLabel(/^(Peaceful|Joyful|Curious|Anxious|Scared|Eerie|Sad|Excited|Confused|Angry|Nostalgic|Relieved|Lonely|Helpless|Embarrassed|Loved|Overwhelmed|Guilty)(,.*)?$/).count() === 18, 'R15 18 mood chips in total');
  await tap('Eerie'); await tap('Guilty');
  ok(await summary() === 'Joyful (primary), Eerie, Guilty', 'R16 selection order preserved');
  await tap('Loved');
  ok(await summary() === 'Joyful (primary), Eerie, Guilty' && await count('Up to 3 feelings. Remove one to choose another.') === 1, 'R17 fourth blocked, nothing replaced');
  await p.screenshot({ path: `${out}/r3-expanded.png` });
  await label('Show fewer feelings').click(); await wait(250);
  ok(await summary() === 'Joyful (primary), Eerie, Guilty' && await count('More · 2 selected') === 1, 'R18 collapse keeps hidden selections; summary lists them');
  await tap('Joyful');
  ok(await summary() === 'Eerie (primary), Guilty', 'R19 removing primary promotes next');
  await p.getByText('Detailed record', { exact: true }).click(); await wait(400);
  ok(await summary() === 'Eerie (primary), Guilty', 'R20 Detailed shares the selection');
  await label('More feelings, 2 selected').click(); await wait(200); await tap('Helpless');
  await p.getByText('Quick record', { exact: true }).click(); await wait(400);
  ok(await summary() === 'Eerie (primary), Guilty, Helpless', 'R21 switching back keeps all three');

  // focus loss keeps the unfinished entry
  await p.getByText('Cancel', { exact: true }).click(); await wait(600);
  await p.getByRole('button', { name: 'Keep Draft & Exit', exact: true }).click(); await wait(900); // unfinished entry is now protected
  await p.getByRole('tab', { name: 'Record', exact: true }).click(); await wait(900);
  await p.getByRole('button', { name: 'Continue Dream', exact: true }).click(); await wait(500);
  ok(url() === '/record' && await summary() === 'Eerie (primary), Guilty, Helpless', 'R22 leaving and returning to Record keeps the selection');

  await p.getByText('Save & reveal card').click(); await wait(2800);
  const after = await all();
  const added = after.filter((d) => !before.some((x) => x.id === d.id));
  const nd = added[0];
  ok(added.length === 1 && nd.mood === 'eerie' && eq(nd.moods, ['eerie', 'guilty', 'helpless']), 'R23 one dream saved with new moods, mood = primary');
  ok(['common', 'rare', 'epic', 'legendary'].includes(nd.card.rarity) && url().startsWith('/reveal/'), 'R24 card generated, reveal opened');
  ok(eq(after.filter((d) => d.id !== nd.id), before), 'R25 existing dreams/cards/rarity untouched');
  await p.getByRole('tab', { name: 'Record', exact: true }).click().catch(() => {}); await go('/record');
  ok(await summary() === 'none yet', 'R26 after a successful save the selection is empty again');

  // ---------- Card detail ----------
  await go('/card/' + nd.id);
  ok(await label('Emotions: Eerie (primary), Guilty, Helpless').count() === 1, 'C1 detail lists new moods with primary');
  await go('/card/107');
  ok(await label('Emotion: Eerie').count() === 1, 'C2 old Eerie dream still labelled Eerie');

  // ---------- Edit ----------
  const l103 = await rec('103');
  await go('/card/103'); await label('Edit dream').click(); await wait(1000);
  ok(await summary() === 'Anxious (primary)' && await p.getByText('No changes yet.').count() === 1, 'E1 legacy dream opens with its mood, clean');
  await tap('Anxious');
  ok(await summary() === 'none yet' && await p.getByText('No changes yet.').count() === 0, 'E2 can clear every mood while editing (dirty)');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  ok(url() === '/edit/103' && await count(ERR) === 1 && eq(await rec('103'), l103), 'E3 save with zero moods refused; record unchanged');
  await p.screenshot({ path: `${out}/r4-edit-error.png` });
  await label('More feelings').click(); await wait(200); await tap('Overwhelmed');
  ok(await count(ERR) === 0, 'E4 selecting a mood clears the error');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  const s103 = await rec('103');
  ok(s103.mood === 'overwhelmed' && eq(s103.moods, ['overwhelmed']) && eq(s103.card, l103.card) && s103.createdAt === l103.createdAt && s103.dreamDate === l103.dreamDate, 'E5 saved new mood; card, rarity, dates kept');

  const l104 = await rec('104');
  await go('/card/104'); await label('Edit dream').click(); await wait(1000);
  await tap('Curious');
  await label('Cancel editing').click(); await wait(700);
  ok(await count('Unsaved changes') === 1, 'E6 clearing moods triggers Unsaved Changes');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1200);
  ok(url() === '/edit/104' && await count('Unsaved changes') === 0 && await count(ERR) === 1 && eq(await rec('104'), l104), 'E7 dialog Save with zero moods: refused, dialog closes, error shown, record unchanged');
  await label('Cancel editing').click(); await wait(700);
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(500);
  ok(url() === '/edit/104' && await summary() === 'none yet', 'E8 Keep Editing keeps the edit');
  await label('Cancel editing').click(); await wait(700);
  await label('Discard Changes').click(); await wait(1000);
  ok(url() === '/card/104' && eq(await rec('104'), l104), 'E9 Discard leaves the stored dream untouched');

  await go('/card/107'); await label('Edit dream').click(); await wait(1000);
  ok(await summary() === 'Eerie (primary)' && await label('More feelings, 1 selected').count() === 1, 'E10 Eerie dream opens with Eerie selected under collapsed More');
  const l107 = await rec('107');
  await p.getByLabel('What happened').fill(l107.text + ' The petals were warm.');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  const s107 = await rec('107');
  ok(!('moods' in s107) && s107.mood === 'eerie' && eq(s107.card, l107.card), 'E11 text-only edit keeps legacy {mood} shape and card');

  // ---------- Restart + other screens ----------
  await p.reload({ waitUntil: 'networkidle' }); await wait(1200);
  ok(eq((await rec(nd.id)).moods, ['eerie', 'guilty', 'helpless']) && (await all()).length === seed.length + 1, 'P1 new moods persist after reload');
  await go('/calendar'); ok(await count('Dream Calendar') === 1, 'P2 calendar renders');
  ok(errs.length === 0, 'P3 no page errors ' + JSON.stringify(errs));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
