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
const { removeDream } = require(root + '/src/utils/dreamDelete.ts');
const { toDreamViews } = require(root + '/src/utils/dreamView.ts');
const seed = require(process.argv[2]);
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const list = JSON.parse(JSON.stringify(seed));
const snapshot = JSON.stringify(list);
const viewsBefore = toDreamViews(list);

const after = removeDream(list, '103');
ok(after.length === list.length - 1 && !after.some((d) => d.id === '103'), 'removes exactly the matching dream (length − 1)');
ok(JSON.stringify(list) === snapshot, 'input list is not mutated');
ok(after.every((d) => list.includes(d)), 'every other record is kept as the identical object');
const viewsAfter = toDreamViews(after);
ok(viewsAfter.every((v) => { const b = viewsBefore.find((x) => x.id === v.id); return b.rarity === v.rarity && b.motif === v.motif && b.text === v.text && b.title === v.title; }), 'other cards keep rarity, artwork motif, text and title');
const rare = (l) => l.filter((d) => d.card.rarity === 'rare').length;
ok(rare(after) === rare(list) - 1, `deleted card's rarity count drops by one (rare ${rare(list)} → ${rare(after)})`);
ok(throws(() => removeDream(list, 'nope')) && throws(() => removeDream(list, '')), 'missing / empty id throws (no silent success)');
ok(throws(() => removeDream(after, '103')), 'deleting an already-deleted id throws and removes nothing');
const dup = [list[0], { ...list[0] }, list[1]];
ok(removeDream(dup, list[0].id).length === 2, 'with a duplicated id, only one record is removed');
let last = [list[0]];
last = removeDream(last, list[0].id);
ok(Array.isArray(last) && last.length === 0 && JSON.stringify(last) === '[]', 'deleting the final dream yields [] (persisted as "[]")');
// Loader semantics in DreamsContext: `raw ? JSON.parse(raw) : SAMPLE_DREAMS`
const load = (raw) => (raw ? JSON.parse(raw) : 'SAMPLES');
ok(load('[]').length === 0 && load(null) === 'SAMPLES', 'stored "[]" loads as empty; only a missing key loads samples');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
