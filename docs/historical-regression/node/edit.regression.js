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
const { applyDreamEdit } = require(root + '/src/utils/dreamEdit.ts');
const { toDreamViews, motifFor } = require(root + '/src/utils/dreamView.ts');
const { generateCard, RARITY_ODDS } = require(root + '/src/utils/generateCard.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const clone = (x) => JSON.parse(JSON.stringify(x));

// Legacy record: no title, details or motif (as saved by earlier versions).
const legacy = { id: '1731740000000', text: 'I was flying over a silver ocean under two moons.', mood: 'peaceful', createdAt: '2026-11-10T07:00:00.000Z',
  card: { title: 'The Flight Reverie', rarity: 'legendary', element: 'Air', glyph: 'x', symbols: ['Mystery'], interpretation: 'Original interpretation.' } };
const other = { id: '2', text: 'A door hummed in a field.', mood: 'curious', createdAt: '2026-11-11T07:00:00.000Z', card: { title: 'The Door Reverie', rarity: 'common', element: 'Earth', glyph: 'y', symbols: ['Door'], interpretation: 'i' } };
const list = [clone(legacy), clone(other)];
const motifBefore = motifFor(legacy);
const viewBefore = toDreamViews(list).find((v) => v.id === legacy.id);

// Edit text so the derived motif WOULD change (text now about a clock), plus title and every field.
const edit = { text: '  A huge clock in a clearing, ringed by mushrooms.  ', moods: ['anxious'], title: 'Ringing Hours',
  details: { people: ['My sister'], place: ' The old school ', tags: ['Water', 'Bells'], vividness: 4, lucid: true } };
const edited = applyDreamEdit(clone(legacy), edit);
const nextList = list.map((d) => (d.id === legacy.id ? edited : d));

ok(edited.id === legacy.id && edited.createdAt === legacy.createdAt, 'id and createdAt preserved');
ok(JSON.stringify(edited.card) === JSON.stringify(legacy.card), 'generated card (rarity, symbols, element, title, glyph, interpretation) unchanged');
ok(edited.text === 'A huge clock in a clearing, ringed by mushrooms.', 'dream text updated (trimmed)');
ok(edited.mood === 'anxious', 'mood updated');
ok(edited.title === 'Ringing Hours', 'custom title stored');
ok(JSON.stringify(edited.details) === JSON.stringify({ people: ['My sister'], place: 'The old school', tags: ['Water', 'Bells'], vividness: 4, lucid: true }), 'people / place / tags / vividness / lucid stored');
ok(nextList.length === list.length && nextList.filter((d) => d.id === legacy.id).length === 1, 'no duplicate record; count unchanged');
ok(edited.motif === motifBefore && motifBefore === 'moths', `pre-edit motif frozen on first edit (${motifBefore})`);
const viewAfter = toDreamViews(nextList).find((v) => v.id === legacy.id);
ok(viewAfter.motif === viewBefore.motif, 'displayed artwork motif unchanged after editing text');
ok(viewAfter.rarity === viewBefore.rarity && viewAfter.no === viewBefore.no && viewAfter.element === viewBefore.element, 'rarity, card number and element unchanged');
ok(viewAfter.title === 'Ringing Hours', 'displayed title reflects the edit');
const derivedNow = motifFor({ ...edited, motif: undefined });
ok(derivedNow !== edited.motif, `without the frozen motif, the art would have changed (${derivedNow}) — preservation is necessary`);

// Second edit keeps the originally frozen motif.
const edited2 = applyDreamEdit(clone(edited), { text: 'Glass trees and bells.', moods: ['joyful'], title: null });
ok(edited2.motif === motifBefore, 'second edit keeps the original frozen motif');
ok(edited2.title === undefined && toDreamViews([edited2])[0].title === legacy.card.title, 'clearing the title falls back to the card title');
ok(JSON.stringify(edited2.details) === JSON.stringify(edited.details), 'details untouched when not part of the edit');

// Removing optional values deletes them instead of writing empty defaults; non-editable keys survive.
const withExtra = { ...clone(edited), details: { ...edited.details, futureKey: 'keep me' } };
const cleared = applyDreamEdit(withExtra, { text: 'x y z', moods: ['peaceful'], details: { people: [], place: '  ', tags: [] } });
ok(JSON.stringify(cleared.details) === JSON.stringify({ futureKey: 'keep me' }), 'emptied fields removed; unknown detail keys preserved');
const noDetails = applyDreamEdit(clone(legacy), { text: 'Still flying.', moods: ['peaceful'], details: {} });
ok(!('details' in noDetails), 'record without details does not gain an empty details object');

// Legacy record views and unedited cards are unaffected.
ok(motifFor(other) === toDreamViews([other])[0].motif && !('motif' in other), 'unedited record: motif still derived, no field added');
ok(motifFor({ ...legacy, motif: 'not-a-motif' }) === motifBefore, 'invalid stored motif falls back to derived art');

// Editing never rolls rarity: stub Math.random and confirm applyDreamEdit does not call it.
const realRandom = Math.random; let calls = 0; Math.random = () => { calls++; return realRandom(); };
for (let i = 0; i < 100; i++) applyDreamEdit(clone(legacy), edit);
Math.random = realRandom;
ok(calls === 0, 'editing makes zero Math.random() calls (no rarity re-roll)');
ok(RARITY_ODDS.map((o) => o.percent).join('/') === '50/32/14/4', 'rarity odds unchanged (50/32/14/4)');
ok(typeof generateCard('new dream text', 'curious').rarity === 'string', 'new-dream generation still works');

// Input record is not mutated.
const frozen = clone(legacy); applyDreamEdit(frozen, edit);
ok(JSON.stringify(frozen) === JSON.stringify(legacy), 'original record object is not mutated');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
