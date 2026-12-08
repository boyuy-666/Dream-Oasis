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
  const notice = (t) => p.getByText(t, { exact: true }).count();
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  await p.goto('http://localhost:8770/');
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [KEY, seed]);

  // ---------- Record ----------
  await go('/record');
  ok(await p.getByText('How did it feel?', { exact: true }).count() === 1 && await p.getByText('Select up to 3', { exact: true }).count() === 1, 'R1 heading + helper shown');
  ok(await summary() === 'Peaceful (primary)', 'R2 default selection is Peaceful (primary)');
  ok(eq(await Promise.all(['Peaceful', 'Joyful', 'Curious', 'Anxious', 'Eerie'].map(visible)), [true, true, true, true, true]), 'R3 five original moods visible');
  ok(!(await visible('Sad')) && !(await visible('Lonely')), 'R4 extra moods hidden until More');
  await p.screenshot({ path: `${out}/m1-record-default.png` });
  await tap('Peaceful');
  ok(await summary() === 'Peaceful (primary)' && await notice('Keep at least one feeling.') === 1, 'R5 last feeling cannot be removed; subtle notice');
  await tap('Eerie');
  ok(await summary() === 'Peaceful (primary), Eerie', 'R6 second mood appended');
  await label('More feelings').click(); await wait(250);
  ok(eq(await Promise.all(['Sad', 'Excited', 'Confused', 'Angry', 'Nostalgic', 'Scared', 'Relieved', 'Lonely'].map(visible)), Array(8).fill(true)), 'R7 More reveals eight extra moods');
  await tap('Sad');
  ok(await summary() === 'Peaceful (primary), Eerie, Sad', 'R8 third (More) mood selected');
  await tap('Joyful');
  ok(await summary() === 'Peaceful (primary), Eerie, Sad' && await notice('Up to 3 feelings. Remove one to choose another.') === 1, 'R9 fourth blocked with notice, nothing replaced');
  await p.screenshot({ path: `${out}/m2-record-expanded-limit.png` });
  await label('Show fewer feelings').click(); await wait(250);
  ok(!(await visible('Sad')) && await summary() === 'Peaceful (primary), Eerie, Sad', 'R10 collapse keeps hidden selection, summary still lists it');
  ok(await label('More feelings, 1 selected').count() === 1 && await p.getByText('More · 1 selected', { exact: true }).count() === 1, 'R11 collapsed More shows hidden count');
  await p.screenshot({ path: `${out}/m3-record-collapsed.png` });
  await tap('Peaceful');
  ok(await summary() === 'Eerie (primary), Sad', 'R12 removing primary promotes next');
  ok(await label('Eerie, primary feeling').count() === 1, 'R13 chip a11y label marks primary');
  await p.getByText('Detailed record', { exact: true }).click(); await wait(400);
  ok(await summary() === 'Eerie (primary), Sad', 'R14 Detailed mode shares the selection');
  await label('More feelings, 1 selected').click(); await wait(200);
  await tap('Nostalgic');
  await p.getByText('Quick record', { exact: true }).click(); await wait(400);
  ok(await summary() === 'Eerie (primary), Sad, Nostalgic', 'R15 switching back keeps all three');
  const before = await all();
  await p.getByLabel('Your dream').fill('A train of paper birds carried me past my childhood street at dusk.');
  await p.getByText('Save & reveal card').click(); await wait(2800);
  const after = await all();
  const added = after.filter((d) => !before.some((x) => x.id === d.id));
  ok(added.length === 1, 'R16 exactly one dream / card created');
  const nd = added[0];
  ok(nd && nd.mood === 'eerie' && eq(nd.moods, ['eerie', 'sad', 'nostalgic']), `R17 stored mood=primary and ordered moods (${nd && nd.mood} ${nd && JSON.stringify(nd.moods)})`);
  ok(nd && ['common', 'rare', 'epic', 'legendary'].includes(nd.card.rarity) && nd.card.title && nd.dreamDate, 'R18 card with rarity, title and dreamDate saved');
  ok(url().startsWith('/reveal/'), 'R19 reveal opened');
  await go('/record');
  ok(await summary() === 'Peaceful (primary)', 'R20 next new dream resets to Peaceful');

  // ---------- Card detail ----------
  await go('/card/' + nd.id);
  ok(await label('Emotions: Eerie (primary), Sad, Nostalgic').count() === 1, 'C1 detail lists all emotions, primary marked');
  ok(await p.getByText('Primary', { exact: true }).count() === 1, 'C2 visible Primary tag');
  await p.screenshot({ path: `${out}/m4-detail-multi.png`, fullPage: true });
  await go('/card/103');
  ok(await label('Emotion: Anxious').count() === 1 && await p.getByText('Primary', { exact: true }).count() === 0, 'C3 legacy record shows its single emotion');

  // ---------- Edit ----------
  const legacy = await rec('103');
  await label('Edit dream').click(); await wait(1000);
  ok(await summary() === 'Anxious (primary)', 'E1 legacy initialises as [mood]');
  ok(await p.getByText('No changes yet.').count() === 1, 'E2 clean on open');
  await tap('Joyful');
  ok(await p.getByText('No changes yet.').count() === 0, 'E3 adding emotion makes form dirty');
  await tap('Joyful');
  ok(await p.getByText('No changes yet.').count() === 1, 'E4 reverting emotion makes form clean again');
  await tap('Curious'); await tap('Anxious');
  ok(await summary() === 'Curious (primary)', 'E5 primary changed in editor');
  await label('Cancel editing').click(); await wait(700);
  ok(await p.getByText('Unsaved changes', { exact: true }).count() === 1, 'E6 emotion change triggers Unsaved Changes dialog');
  await p.getByRole('button', { name: 'Keep Editing', exact: true }).click(); await wait(500);
  ok(url() === '/edit/103' && await summary() === 'Curious (primary)', 'E7 Keep Editing preserves emotion edits');
  await label('Cancel editing').click(); await wait(700);
  await label('Discard Changes').click(); await wait(1000);
  ok(eq(await rec('103'), legacy), 'E8 Discard leaves record untouched (still legacy shape)');
  await label('Edit dream').click(); await wait(1000);
  await label('More feelings').click(); await wait(200);
  await tap('Scared'); await tap('Lonely'); await tap('Anxious');
  ok(await summary() === 'Scared (primary), Lonely', 'E9 primary promoted to Scared');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  const saved = await rec('103');
  ok(saved.mood === 'scared' && eq(saved.moods, ['scared', 'lonely']), 'E10 save persists moods + primary');
  ok(eq(saved.card, legacy.card) && saved.createdAt === legacy.createdAt && saved.id === legacy.id && saved.dreamDate === legacy.dreamDate, 'E11 card, rarity, createdAt, id, dreamDate preserved');
  ok(url() === '/card/103' && await label('Emotions: Scared (primary), Lonely').count() === 1, 'E12 detail reflects edit');

  // text-only edit on another legacy record keeps shape
  const l104 = await rec('104');
  await go('/card/104'); await label('Edit dream').click(); await wait(1000);
  await p.getByLabel('What happened').fill(l104.text + ' It smelled of rain.');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  const s104 = await rec('104');
  ok(!('moods' in s104) && s104.mood === 'curious' && s104.text.endsWith('rain.'), 'E13 legacy edit without emotion change keeps {mood} only');

  // dirty via pending tag draft still works together with mood
  await go('/card/105'); await label('Edit dream').click(); await wait(1000);
  await label('More feelings').click(); await wait(200); await tap('Relieved');
  await p.getByLabel('Add your own').fill('Lantern');
  await p.getByRole('button', { name: 'Save Changes', exact: true }).last().click(); await wait(1500);
  const s105 = await rec('105');
  ok(eq(s105.moods, ['peaceful', 'relieved']) && s105.details && s105.details.tags.includes('Lantern'), 'E14 pending tag + mood change saved together');

  // ---------- Restart persistence + other screens ----------
  await go('/collection');
  await p.reload({ waitUntil: 'networkidle' }); await wait(1200);
  const r = await rec(nd.id);
  ok(eq(r.moods, ['eerie', 'sad', 'nostalgic']) && (await all()).length === seed.length + 1, 'P1 data persists across reload, nothing reset');
  await go('/calendar'); ok(await p.getByText('Dream Calendar', { exact: true }).count() === 1, 'P2 calendar still renders');
  await go('/'); ok(errs.length === 0, 'P3 no page errors ' + JSON.stringify(errs));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
