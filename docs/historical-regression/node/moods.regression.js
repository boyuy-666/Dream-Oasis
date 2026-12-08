// Loads real TS sources (with the @/ alias) and tests the Edit Dream data logic.
const fs = require('fs'), path = require('path'), Module = require('module');
const root = process.cwd(), ts = require(root + '/node_modules/typescript');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req.startsWith('@/')) {
    const base = path.join(root, 'src', req.slice(2));
    for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return base + ext;
  }
  return origResolve.call(this, req, parent, ...rest);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, file) => {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  m._compile(out, file);
};
const M = require(root + '/src/utils/moodSelection.ts');
const { MOODS, PRIMARY_MOODS, MORE_MOODS, DEFAULT_MOODS, MAX_MOODS } = require(root + '/src/data/moods.ts');
const { applyDreamEdit } = require(root + '/src/utils/dreamEdit.ts');
const { toDreamViews } = require(root + '/src/utils/dreamView.ts');
const { generateCard, RARITY_ODDS } = require(root + '/src/utils/generateCard.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (x) => JSON.parse(JSON.stringify(x));
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// catalogue
ok(eq(PRIMARY_MOODS.map((m) => m.label), ['Peaceful', 'Joyful', 'Curious', 'Anxious', 'Scared']), '1 five visible moods: Peaceful Joyful Curious Anxious Scared');
ok(eq(MORE_MOODS.map((m) => m.label), ['Eerie', 'Sad', 'Excited', 'Confused', 'Angry', 'Nostalgic', 'Relieved', 'Lonely', 'Helpless', 'Embarrassed', 'Loved', 'Overwhelmed', 'Guilty']), '2 thirteen moods under More (Eerie moved there)');
ok(eq(MORE_MOODS.slice(-5).map((m) => m.key), ['helpless', 'embarrassed', 'loved', 'overwhelmed', 'guilty']), '2b new keys exact');
ok(!MOODS.some((m) => /amaz|awe/i.test(m.key)), '2c no Amazed / Awe');
ok(MOODS.length === 18 && new Set(MOODS.map((m) => m.key)).size === 18, '18 unique supported moods');
ok(['peaceful','joyful','curious','anxious','eerie','sad','excited','confused','angry','nostalgic','scared','relieved','lonely'].every(M.isMood), 'all previously stored keys still supported');
ok(MOODS.every((m) => M.isMood(m.key) && M.moodSelectionError([m.key]) === null), 'every one of the 18 moods validates for saving');
ok(eq(DEFAULT_MOODS, []) && MAX_MOODS === 3, '3 default selection is empty, max 3');

// toggle
let r = M.toggleMood([], 'peaceful'); ok(r.outcome === 'added' && eq(r.moods, ['peaceful']), '4 first selection from empty becomes primary');
r = M.toggleMood(r.moods, 'eerie'); ok(r.outcome === 'added' && eq(r.moods, ['peaceful', 'eerie']), '5 add second keeps order');
r = M.toggleMood(r.moods, 'sad'); ok(eq(r.moods, ['peaceful', 'eerie', 'sad']), '6 third (hidden More mood) appended');
const full = r.moods;
r = M.toggleMood(full, 'joyful'); ok(r.outcome === 'limit' && eq(r.moods, full), '7 fourth blocked, nothing replaced');
r = M.toggleMood(full, 'peaceful'); ok(r.outcome === 'removed' && eq(r.moods, ['eerie', 'sad']), '8 removing primary promotes next');
r = M.toggleMood(full, 'eerie'); ok(eq(r.moods, ['peaceful', 'sad']), '9 removing middle keeps order');
ok(eq(full, ['peaceful', 'eerie', 'sad']), '10 toggle never mutates input');
r = M.toggleMood(['curious'], 'curious'); ok(r.outcome === 'removed' && eq(r.moods, []), '11 last mood can be removed (form may be empty)');
ok(M.formMoodError([]) === null && M.formMoodError(['sad', 'guilty', 'loved']) === null, '11b form validation allows 0-3');
ok(M.formMoodError(['sad', 'guilty', 'loved', 'eerie']) !== null && M.formMoodError(['sad', 'sad']) !== null && M.formMoodError(['nope']) !== null, '11c form validation still rejects >3, duplicates, unsupported');

// validation
ok(M.moodSelectionError(['peaceful']) === null && M.moodSelectionError(['sad', 'lonely', 'angry']) === null, '12 valid 1 and 3');
ok(M.moodSelectionError([]) === 'Choose at least one feeling before saving your dream.', '13 empty rejected for saving with the specified message');
ok(M.moodSelectionError(['sad', 'lonely', 'angry', 'eerie']) !== null, '14 >3 rejected');
ok(M.moodSelectionError(['sad', 'sad']) !== null, '15 duplicates rejected');
ok(M.moodSelectionError(['sad', 'happy']) !== null && M.moodSelectionError('sad') !== null && M.moodSelectionError(undefined) !== null, '16 unsupported/non-array rejected');
ok(throws(() => M.assertValidMoods([])) && !throws(() => M.assertValidMoods(['guilty'])), '17 store assertion still requires 1-3');

// effective moods / legacy
ok(eq(M.effectiveMoods({ mood: 'eerie' }), ['eerie']), '18 legacy {mood} reads as [mood]');
ok(eq(M.effectiveMoods({ mood: 'curious', moods: ['curious', 'nostalgic'] }), ['curious', 'nostalgic']), '19 new record reads moods');
ok(eq(M.effectiveMoods({ mood: 'curious', moods: [] }), ['curious']), '20 empty moods falls back to mood');
ok(eq(M.effectiveMoods({ mood: 'joyful', moods: ['x', 'sad', 'sad', 'angry', 'eerie', 'lonely'] }), ['sad', 'angry', 'eerie']), '21 malformed moods cleaned and capped');
ok(eq(M.effectiveMoods({ mood: 'bogus' }), []), '22 genuinely invalid data reads as empty (never Peaceful)');
ok(M.moodLabel('nostalgic') === 'Nostalgic' && M.moodLabel('wistful') === 'Wistful', '23 labels; unknown never mislabelled as Curious');
ok(M.sameMoods(['a', 'b'], ['a', 'b']) && !M.sameMoods(['a', 'b'], ['b', 'a']) && !M.sameMoods(['a'], ['a', 'b']), '24 sameMoods order-sensitive');

// edit
const card = generateCard('A lantern drifted through a flooded library.', 'curious'); card.rarity = 'legendary';
const legacy = { id: '9', text: 'A lantern drifted through a flooded library.', mood: 'curious', createdAt: '2026-11-01T07:00:00.000Z', card };
const keep = applyDreamEdit(clone(legacy), { text: 'A lantern drifted through a flooded library.' });
ok(!('moods' in keep) && keep.mood === 'curious', '25 legacy edit without emotion change keeps {mood} shape');
const ed = applyDreamEdit(clone(legacy), { text: legacy.text, moods: ['nostalgic', 'curious'] });
ok(eq(ed.moods, ['nostalgic', 'curious']) && ed.mood === 'nostalgic', '26 edit writes moods and primary mood');
ok(eq(ed.card, legacy.card) && ed.id === legacy.id && ed.createdAt === legacy.createdAt && ed.card.rarity === 'legendary', '27 edit preserves id/createdAt/card/rarity');
const reorder = applyDreamEdit(clone(ed), { text: legacy.text, moods: ['curious', 'nostalgic'] });
ok(reorder.mood === 'curious' && eq(reorder.moods, ['curious', 'nostalgic']), '28 primary change by reorder persisted');
ok(throws(() => applyDreamEdit(clone(legacy), { text: 'abc', moods: [] })), '29 edit with empty moods rejected');
ok(throws(() => applyDreamEdit(clone(legacy), { text: 'abc', moods: ['sad', 'sad'] })), '30 edit with duplicate moods rejected');
ok(throws(() => applyDreamEdit(clone(legacy), { text: 'abc', moods: ['a', 'b', 'c', 'd'] })), '31 edit with >3 moods rejected');
const input = ['sad', 'eerie']; const ed2 = applyDreamEdit(clone(legacy), { text: 'abc', moods: input }); input.push('angry');
ok(eq(ed2.moods, ['sad', 'eerie']), '32 stored moods copied, not aliased');

const ed3 = applyDreamEdit(clone(legacy), { text: 'abc', moods: ['helpless', 'loved', 'overwhelmed'] });
ok(ed3.mood === 'helpless' && eq(ed3.moods, ['helpless', 'loved', 'overwhelmed']), '32b new moods save through edit');

// view model
const views = toDreamViews([legacy, { ...ed, id: '11' }, { ...legacy, id: '10', mood: 'sad', moods: ['sad', 'excited', 'lonely'] }]);
const byId = Object.fromEntries(views.map((v) => [v.id, v]));
ok(eq(byId['9'].emotions, ['Curious']) && byId['9'].emotion === 'Curious', '33 legacy view shows single emotion');
ok(eq(byId['10'].emotions, ['Sad', 'Excited', 'Lonely']) && byId['10'].emotion === 'Sad', '34 new moods labelled correctly (not Curious)');

// generation uses primary only; odds unchanged
const a = generateCard('Wolves sang under a broken bridge.', 'sad'), b = generateCard('Wolves sang under a broken bridge.', 'sad');
ok(a.title === b.title && a.element === b.element && eq(a.symbols, b.symbols), '35 generateCard deterministic content for new mood');
ok(eq(RARITY_ODDS.map((o) => [o.rarity, o.percent]), [['common', 50], ['rare', 32], ['epic', 14], ['legendary', 4]]), '36 rarity odds unchanged 50/32/14/4');
const bad = toDreamViews([{ ...legacy, id: '12', mood: 'wistful' }, { ...legacy, id: '13', mood: undefined }]);
ok(bad[0].emotion === 'Wistful' || bad[1].emotion === 'Wistful', '37b unreadable mood shows its own value, not Curious/Peaceful');
ok(bad.some((v) => v.emotion === 'Unknown'), '37c missing mood shows Unknown');
ok(eq(byId['11'].emotions, ['Nostalgic', 'Curious']), '37 edited view lists ordered emotions');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
