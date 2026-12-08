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
const D = require(root + '/src/utils/dreamDates.ts');
let fails = 0; const ok = (c, m) => { if (!c) { console.log('FAIL ' + m + `  [TZ=${process.env.TZ}]`); fails++; } else if (process.env.VERBOSE) console.log('ok   ' + m); };
// strict parsing
ok(D.isValidDateKey('2024-02-29') && !D.isValidDateKey('2023-02-29'), 'leap day valid only in leap years');
ok(!D.isValidDateKey('2026-02-30') && !D.isValidDateKey('2026-13-01') && !D.isValidDateKey('2026-00-10') && !D.isValidDateKey('2026-04-31'), 'rejects Feb 30, month 13/00, Apr 31');
ok(!D.isValidDateKey('2026-1-05') && !D.isValidDateKey('2026-01-5') && !D.isValidDateKey(' 2026-01-05') && !D.isValidDateKey('2026-01-05T00:00') && !D.isValidDateKey(20260105) && !D.isValidDateKey(undefined), 'rejects loose formats / non-strings');
ok(D.isLeapYear(2000) && !D.isLeapYear(1900) && D.isLeapYear(2028), 'century leap rules');
// arithmetic
ok(D.addDays('2026-01-01', -1) === '2025-12-31' && D.addDays('2025-12-31', 1) === '2026-01-01', 'year boundary day arithmetic');
ok(D.addDays('2024-02-28', 1) === '2024-02-29' && D.addDays('2023-02-28', 1) === '2023-03-01', 'Feb 28 → 29 (leap) / Mar 1 (non-leap)');
ok(D.addDays('2026-03-08', 1) === '2026-03-09' && D.addDays('2026-11-01', 1) === '2026-11-02' && D.addDays('2026-03-29', -1) === '2026-03-28', 'DST transition days (US Mar 8 / Nov 1, EU Mar 29)');
// today / yesterday from local components (incl. just after midnight on DST days)
const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);
ok(D.todayKey(local(2026, 11, 17, 0, 1)) === '2026-11-17' && D.yesterdayKey(local(2026, 11, 17, 0, 1)) === '2026-11-16', 'today/yesterday just after local midnight');
ok(D.todayKey(local(2026, 11, 17, 23, 59)) === '2026-11-17', 'today just before local midnight');
ok(D.yesterdayKey(local(2026, 3, 9, 0, 30)) === '2026-03-08' && D.yesterdayKey(local(2026, 11, 2, 0, 30)) === '2026-11-01', 'yesterday across DST changes');
ok(D.yesterdayKey(local(2024, 3, 1, 9)) === '2024-02-29' && D.yesterdayKey(local(2026, 1, 1, 9)) === '2025-12-31', 'yesterday across leap day and New Year');
ok(D.isFutureKey('2026-11-18', local(2026, 11, 17, 23, 59)) && !D.isFutureKey('2026-11-17', local(2026, 11, 17, 0, 0)), 'future detection at day edges');
// createdAt fallback uses the LOCAL calendar day
const iso = local(2026, 11, 16, 23, 30).toISOString();
ok(D.localDateKeyFromISO(iso) === '2026-11-16', `11:30 PM local stays on the local day (${iso})`);
const early = local(2026, 11, 17, 0, 15).toISOString();
ok(D.effectiveDreamDate({ createdAt: early }) === '2026-11-17', '12:15 AM local is that local day');
ok(D.effectiveDreamDate({ createdAt: early, dreamDate: '2026-10-20' }) === '2026-10-20', 'stored dreamDate wins');
ok(D.effectiveDreamDate({ createdAt: early, dreamDate: '2026-02-30' }) === '2026-11-17', 'invalid stored dreamDate falls back to createdAt');
// formatting
const now = local(2026, 11, 17, 10);
ok(D.formatDreamDateChip('2026-11-17', now) === 'Today · Nov 17' && D.formatDreamDateChip('2026-11-16', now) === 'Yesterday · Nov 16' && D.formatDreamDateChip('2026-10-20', now) === 'Oct 20, 2026', 'chip formats');
ok(D.formatKeyLong('2026-10-20') === 'October 20, 2026' && D.formatKeyWeekday('2026-11-17') === 'Tuesday, November 17', 'long / weekday formats');
// weekdays & grids (Monday first, dynamic rows)
ok(D.weekdayIndex('2026-11-16') === 0 && D.weekdayIndex('2026-11-22') === 6, 'Mon=0 … Sun=6');
const nov = D.monthGrid({ year: 2026, month: 11 });
ok(nov.length === 6 && nov[0][6] === '2026-11-01' && nov[0][5] === null && nov[5][0] === '2026-11-30', 'Nov 2026 (starts Sunday): 6 rows, 1st under Sunday');
const mar = D.monthGrid({ year: 2026, month: 3 });
ok(mar.length === 6 && mar[0][6] === '2026-03-01' && mar[5][1] === '2026-03-31', 'Mar 2026: 31 days starting Sunday → 6 rows');
const feb21 = D.monthGrid({ year: 2021, month: 2 });
ok(feb21.length === 4 && feb21[0][0] === '2021-02-01' && feb21[3][6] === '2021-02-28', 'Feb 2021: exactly 4 rows');
const feb24 = D.monthGrid({ year: 2024, month: 2 });
ok(feb24.flat().filter(Boolean).length === 29 && feb24.every((r) => r.length === 7), 'Feb 2024 grid has 29 days, 7 columns');
for (let y = 2023; y <= 2028; y++) for (let m = 1; m <= 12; m++) {
  const g = D.monthGrid({ year: y, month: m });
  const days = g.flat().filter(Boolean);
  if (days.length !== D.daysInMonth(y, m) || g.some((r) => r.length !== 7) || D.weekdayIndex(days[0]) !== g[0].indexOf(days[0])) { ok(false, `grid ${y}-${m}`); }
}
ok(true, 'all 72 month grids 2023–2028 align and have every day');
// month navigation
ok(JSON.stringify(D.addMonths({ year: 2026, month: 12 }, 1)) === '{"year":2027,"month":1}' && JSON.stringify(D.addMonths({ year: 2026, month: 1 }, -1)) === '{"year":2025,"month":12}', 'Dec ↔ Jan navigation');
ok(JSON.stringify(D.addMonths({ year: 2026, month: 11 }, -23)) === '{"year":2024,"month":12}', 'multi-month backwards');
ok(D.compareMonths({ year: 2026, month: 11 }, { year: 2026, month: 12 }) < 0 && D.formatMonth({ year: 2027, month: 1 }) === 'January 2027', 'compare / format months');
// grouping
const recs = [
  { id: 'a', createdAt: local(2026, 11, 16, 7).toISOString(), dreamDate: '2026-11-10' },
  { id: 'b', createdAt: local(2026, 11, 17, 7).toISOString(), dreamDate: '2026-11-10' },
  { id: 'c', createdAt: local(2026, 11, 12, 23, 50).toISOString() }, // legacy → local Nov 12
];
const g = D.groupByDreamDate(recs);
ok(g.get('2026-11-10').map((d) => d.id).join() === 'b,a', 'same-date dreams grouped, newest createdAt first');
ok(g.get('2026-11-12').map((d) => d.id).join() === 'c' && g.size === 2, 'legacy record grouped on its local fallback day');
console.log(fails ? `${fails} FAILED [TZ=${process.env.TZ}]` : `ALL PASSED [TZ=${process.env.TZ}]`); process.exitCode = fails ? 1 : 0;
