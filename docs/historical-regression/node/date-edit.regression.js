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
const { toDreamViews } = require(root + '/src/utils/dreamView.ts');
const D = require(root + '/src/utils/dreamDates.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const legacy = { id: '1', text: 'A door in a field hummed.', mood: 'curious', createdAt: new Date(2026, 10, 12, 7).toISOString(),
  card: { title: 'The Door Reverie', rarity: 'epic', element: 'Earth', glyph: 'g', symbols: ['Door'], interpretation: 'i' } };
const base = { text: legacy.text };
const before = toDreamViews([legacy])[0];
ok(before.dreamDate === '2026-11-12', 'legacy record: effective date = local day of createdAt');

const moved = applyDreamEdit(legacy, { ...base, dreamDate: '2026-10-20' });
ok(moved.dreamDate === '2026-10-20' && toDreamViews([moved])[0].dreamDate === '2026-10-20', 'explicit date change persists dreamDate');
ok(moved.id === legacy.id && moved.createdAt === legacy.createdAt && JSON.stringify(moved.card) === JSON.stringify(legacy.card), 'id, createdAt and card (rarity) unchanged');
const after = toDreamViews([moved])[0];
ok(after.motif === before.motif && after.no === before.no && after.rarity === before.rarity, 'artwork motif, card number and rarity unchanged');
const otherEdit = applyDreamEdit(legacy, { ...base, title: 'Renamed' });
ok(!('dreamDate' in otherEdit), 'editing other fields does not add dreamDate to a legacy record');
const keep = applyDreamEdit(moved, { ...base, title: 'Renamed' });
ok(keep.dreamDate === '2026-10-20', 'editing other fields keeps an existing dreamDate');
ok(throws(() => applyDreamEdit(legacy, { ...base, dreamDate: '2026-02-30' })) && throws(() => applyDreamEdit(legacy, { ...base, dreamDate: '2026-1-5' })), 'invalid dates rejected');
const tomorrow = D.addDays(D.todayKey(), 1);
ok(throws(() => applyDreamEdit(legacy, { ...base, dreamDate: tomorrow })), `future date rejected (${tomorrow})`);
ok(applyDreamEdit(legacy, { ...base, dreamDate: '2024-02-29' }).dreamDate === '2024-02-29', 'leap day accepted');
// addDream date rule (mirrors DreamsContext): valid non-future chosen date, else local creation day
const pick = (chosen, now) => (D.isValidDateKey(chosen) && !D.isFutureKey(chosen, now) ? chosen : D.toDateKey(now));
const now = new Date(2026, 10, 17, 9);
ok(pick('2026-11-16', now) === '2026-11-16' && pick(undefined, now) === '2026-11-17' && pick('2026-11-18', now) === '2026-11-17' && pick('bad', now) === '2026-11-17', 'new dreams always get a valid, non-future date');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
