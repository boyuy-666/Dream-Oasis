// Phase 3.0.4.2: dream dates and the Dream Calendar (src/utils/dreamDates.ts).
// Migrates the 28 historical checks HR-DATES-01…17 and 19…29 (docs/historical-regression/
// check-mapping.tsv; HR-DATES-18 is already covered by i18n DT1/DT2/DT4). Every assertion message
// starts with its HR identifier. DD tests run in the host time zone with local wall-clock inputs,
// so they hold in any zone; the DZ tests re-run the zone-sensitive checks in six explicit zones
// (child processes with verified offsets). Calendar grids are compared with an independent
// reference that never calls the production date functions.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { repo } = require('../helpers/register');
const { TIME_ZONES, PROBES, runInTimeZone, zonedDateKey } = require('../helpers/timezones');
const { localISO, makeDream, makeLegacyDream, deepFreeze } = require('../fixtures/dreams');
const D = require('@/utils/dreamDates');

/** A local wall-clock Date (month is 1–12). */
const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);

// ---------- independent calendar reference (no production date code) ----------
const pad2 = (n) => String(n).padStart(2, '0');
const refKey = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
/** Days in a month from the platform's own calendar (day 0 of the next month). */
const refDaysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Sakamoto's weekday formula, Sunday = 0. */
function sakamoto(y, m, d) {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const yy = m < 3 ? y - 1 : y;
  return (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + t[m - 1] + d) % 7;
}
const mondayFirst = (sunday0) => (sunday0 + 6) % 7;
/**
 * Every month of 2023–2028 with its Monday-first leading-blank count, derived by counting days
 * forward from one anchor (2023-01-01 is a Sunday, Monday-first index 6).
 */
function referenceMonths() {
  const months = [];
  let weekday = 6;
  for (let year = 2023; year <= 2028; year++) {
    for (let month = 1; month <= 12; month++) {
      const days = refDaysInMonth(year, month);
      months.push({ year, month, lead: weekday, days });
      weekday = (weekday + days) % 7;
    }
  }
  return months;
}
/** The expected Monday-first grid: `lead` nulls, the days in order, nulls to a full last row. */
function referenceGrid({ year, month, lead, days }) {
  const cells = [...Array(lead).fill(null)];
  for (let d = 1; d <= days; d++) cells.push(refKey(year, month, d));
  while (cells.length % 7) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
/** Explicit grid fixture: day numbers, 0 for an empty cell. */
const gridOf = (year, month, rows) => rows.map((r) => r.map((d) => (d ? refKey(year, month, d) : null)));
const span = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Checks every structural property of one month grid against the expected lead and length. */
function assertGrid(grid, { year, month, lead, days }, id) {
  const tag = `${id} ${year}-${pad2(month)}`;
  const flat = grid.flat();
  assert.equal(grid.length, Math.ceil((lead + days) / 7), `${tag}: row count`);
  grid.forEach((row, i) => assert.equal(row.length, 7, `${tag}: row ${i} has 7 cells`));
  assert.ok(flat.slice(0, lead).every((c) => c === null), `${tag}: ${lead} leading empty cells`);
  assert.notEqual(flat[lead], null, `${tag}: the 1st is in column ${lead} (correct first weekday)`);
  assert.deepEqual(flat.slice(lead, lead + days), span(1, days).map((d) => refKey(year, month, d)),
    `${tag}: every date exactly once, in chronological order, with no gaps`);
  const trailing = flat.slice(lead + days);
  assert.ok(trailing.length < 7 && trailing.every((c) => c === null), `${tag}: only empty cells after the last day`);
}

describe('Date keys', () => {
  test('DD1 strict date-key validation (HR-DATES-01, 02, 03)', () => {
    assert.ok(D.isValidDateKey('2024-02-29'), 'HR-DATES-01 Feb 29 is valid in a leap year');
    assert.ok(!D.isValidDateKey('2023-02-29'), 'HR-DATES-01 Feb 29 is invalid in a common year');
    for (const k of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-04-31', '2026-06-31', '2026-01-00', '2026-01-32']) {
      assert.ok(!D.isValidDateKey(k), `HR-DATES-02 rejects ${k}`);
    }
    for (const k of ['2026-1-05', '2026-01-5', ' 2026-01-05', '2026-01-05 ', '2026-01-05T00:00', '2026/01/05', '20260105', '']) {
      assert.ok(!D.isValidDateKey(k), `HR-DATES-03 rejects the loose format ${JSON.stringify(k)}`);
    }
    for (const v of [20260105, undefined, null, {}, ['2026-01-05'], new Date(2026, 0, 5)]) {
      assert.ok(!D.isValidDateKey(v), `HR-DATES-03 rejects the non-string ${String(v)}`);
    }
    for (const k of ['2026-01-05', '2026-12-31', '2026-04-30']) assert.ok(D.isValidDateKey(k), `HR-DATES-02 accepts ${k}`);
  });
  test('DD2 leap years follow the century rules (HR-DATES-04)', () => {
    for (const y of [2000, 2024, 2028, 2400]) assert.equal(D.isLeapYear(y), true, `HR-DATES-04 ${y} is a leap year`);
    for (const y of [1900, 2023, 2026, 2100]) assert.equal(D.isLeapYear(y), false, `HR-DATES-04 ${y} is not a leap year`);
    assert.ok(D.isValidDateKey('2000-02-29') && !D.isValidDateKey('1900-02-29') && !D.isValidDateKey('2100-02-29'),
      'HR-DATES-04 validation applies the century rules to Feb 29');
  });
  test('DD3 day arithmetic across years, February and month ends (HR-DATES-05, 06)', () => {
    assert.equal(D.addDays('2026-01-01', -1), '2025-12-31', 'HR-DATES-05 back across New Year');
    assert.equal(D.addDays('2025-12-31', 1), '2026-01-01', 'HR-DATES-05 forward across New Year');
    assert.equal(D.addDays('2024-02-28', 1), '2024-02-29', 'HR-DATES-06 Feb 28 → 29 in a leap year');
    assert.equal(D.addDays('2023-02-28', 1), '2023-03-01', 'HR-DATES-06 Feb 28 → Mar 1 in a common year');
    assert.equal(D.addDays('2024-03-01', -1), '2024-02-29', 'HR-DATES-06 Mar 1 → Feb 29 in a leap year');
    assert.equal(D.addDays('2026-01-31', 1), '2026-02-01', 'HR-DATES-05 month end');
    assert.equal(D.addDays('2026-04-30', 1), '2026-05-01', 'HR-DATES-05 30-day month end');
    assert.equal(D.addDays('2026-11-17', 0), '2026-11-17', 'HR-DATES-05 zero days');
    assert.equal(D.addDays('2026-11-17', 365), '2027-11-17', 'HR-DATES-05 one common year');
    assert.equal(D.addDays('2024-01-01', 366), '2025-01-01', 'HR-DATES-06 one leap year');
  });
  test('DD4 adding days never skips or repeats a DST transition day (HR-DATES-07; zones: DZ)', () => {
    assert.equal(D.addDays('2026-03-08', 1), '2026-03-09', 'HR-DATES-07 US spring-forward day + 1');
    assert.equal(D.addDays('2026-03-09', -1), '2026-03-08', 'HR-DATES-07 back onto the US spring-forward day');
    assert.equal(D.addDays('2026-11-01', 1), '2026-11-02', 'HR-DATES-07 US fall-back day + 1');
    assert.equal(D.addDays('2026-11-02', -1), '2026-11-01', 'HR-DATES-07 back onto the US fall-back day');
    assert.equal(D.addDays('2026-03-29', -1), '2026-03-28', 'HR-DATES-07 EU spring-forward day − 1');
    assert.equal(D.addDays('2026-10-25', 1), '2026-10-26', 'HR-DATES-07 EU fall-back day + 1');
  });
});

describe('Today, yesterday and future dates', () => {
  test('DD5 today and yesterday come from local wall-clock components (HR-DATES-08, 09, 10, 11)', () => {
    assert.equal(D.todayKey(local(2026, 11, 17, 0, 1)), '2026-11-17', 'HR-DATES-08 today just after local midnight');
    assert.equal(D.yesterdayKey(local(2026, 11, 17, 0, 1)), '2026-11-16', 'HR-DATES-08 yesterday just after local midnight');
    assert.equal(D.todayKey(local(2026, 11, 17, 23, 59)), '2026-11-17', 'HR-DATES-09 today just before local midnight');
    assert.equal(D.yesterdayKey(local(2026, 3, 9, 0, 30)), '2026-03-08', 'HR-DATES-10 yesterday after the US spring-forward day');
    assert.equal(D.yesterdayKey(local(2026, 11, 2, 0, 30)), '2026-11-01', 'HR-DATES-10 yesterday after the US fall-back day');
    assert.equal(D.yesterdayKey(local(2026, 3, 30, 0, 30)), '2026-03-29', 'HR-DATES-10 yesterday after the EU spring-forward day');
    assert.equal(D.yesterdayKey(local(2026, 10, 26, 0, 30)), '2026-10-25', 'HR-DATES-10 yesterday after the EU fall-back day');
    assert.equal(D.yesterdayKey(local(2024, 3, 1, 9)), '2024-02-29', 'HR-DATES-11 yesterday across the leap day');
    assert.equal(D.yesterdayKey(local(2026, 1, 1, 9)), '2025-12-31', 'HR-DATES-11 yesterday across New Year');
  });
  test('DD6 future detection at the edges of the day (HR-DATES-12)', () => {
    assert.equal(D.isFutureKey('2026-11-18', local(2026, 11, 17, 23, 59)), true, 'HR-DATES-12 tomorrow is future at 23:59');
    assert.equal(D.isFutureKey('2026-11-17', local(2026, 11, 17, 0, 0)), false, 'HR-DATES-12 today is not future at 00:00');
    assert.equal(D.isFutureKey('2026-11-17', local(2026, 11, 17, 23, 59)), false, 'HR-DATES-12 today is not future at 23:59');
    assert.equal(D.isFutureKey('2026-11-16', local(2026, 11, 17, 0, 0)), false, 'HR-DATES-12 yesterday is not future');
    assert.equal(D.isFutureKey('2027-01-01', local(2026, 12, 31, 23, 59)), true, 'HR-DATES-12 next year is future on Dec 31');
    assert.equal(D.isFutureKey('2026-12-31', local(2027, 1, 1, 0, 0)), false, 'HR-DATES-12 Dec 31 is past on Jan 1');
  });
});

describe('Effective dream date', () => {
  test('DD7 a stored timestamp maps to its local calendar day, never the UTC day (HR-DATES-13; zones: DZ)', () => {
    assert.equal(D.localDateKeyFromISO(localISO(2026, 11, 16, 23, 30)), '2026-11-16', 'HR-DATES-13 11:30 PM stays on the local day');
    assert.equal(D.localDateKeyFromISO(localISO(2026, 11, 17, 0, 15)), '2026-11-17', 'HR-DATES-13 12:15 AM is the new local day');
  });
  test('DD8 a valid dreamDate wins; otherwise the local day of a valid createdAt (HR-DATES-14, 15, 16)', () => {
    const early = localISO(2026, 11, 17, 0, 15);
    assert.equal(D.effectiveDreamDate(makeLegacyDream({ id: 'legacy-1', createdAt: early })), '2026-11-17',
      'HR-DATES-14 a legacy record (no dreamDate) uses the local day of createdAt');
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'dated-1', createdAt: early, dreamDate: '2026-10-20' })), '2026-10-20',
      'HR-DATES-15 a valid stored dreamDate wins over createdAt');
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'dated-2', createdAt: localISO(2026, 11, 17, 7), dreamDate: '2026-11-17' })), '2026-11-17',
      'HR-DATES-15 a dreamDate equal to the createdAt day is kept');
    for (const bad of ['2026-02-30', '2026-13-01', '', 'yesterday', '2026-1-5', 20261020, null]) {
      assert.equal(D.effectiveDreamDate(makeDream({ id: 'bad-date', createdAt: early, dreamDate: bad })), '2026-11-17',
        `HR-DATES-16 the invalid stored dreamDate ${JSON.stringify(bad)} falls back to the local createdAt day`);
    }
    // Records with both dates invalid are deliberately not asserted here: Unknown Date (Phase 3.1).
  });
});

describe('Date chips', () => {
  test('DD9 English yesterday and older-date chips (HR-DATES-17; "Today" and Chinese: i18n DT2)', () => {
    const now = local(2026, 11, 17, 10);
    assert.equal(D.formatDreamDateChip('2026-11-16', now), 'Yesterday · Nov 16', 'HR-DATES-17 yesterday chip');
    assert.equal(D.formatDreamDateChip('2026-10-20', now), 'Oct 20, 2026', 'HR-DATES-17 older date chip');
    assert.equal(D.formatDreamDateChip('2026-11-15', now), 'Nov 15, 2026', 'HR-DATES-17 two days ago is a plain date');
    assert.equal(D.formatDreamDateChip('2026-12-31', local(2027, 1, 1, 0, 5)), 'Yesterday · Dec 31', 'HR-DATES-17 yesterday across New Year');
  });
});

describe('Weekdays and month grids', () => {
  test('DD10 weekdays are Monday-first, Monday = 0 … Sunday = 6 (HR-DATES-19)', () => {
    ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
      .forEach((k, i) => assert.equal(D.weekdayIndex(k), i, `HR-DATES-19 ${k}`));
    for (const m of referenceMonths()) {
      for (let d = 1; d <= m.days; d++) {
        const k = refKey(m.year, m.month, d);
        assert.equal(D.weekdayIndex(k), mondayFirst(sakamoto(m.year, m.month, d)), `HR-DATES-19 ${k} (independent formula)`);
      }
    }
  });
  test('DD11 explicit month grids: 6-row, 4-row and leap-February months (HR-DATES-20, 21, 22, 23)', () => {
    const nov2026 = D.monthGrid({ year: 2026, month: 11 });
    assert.deepEqual(nov2026, gridOf(2026, 11, [
      [0, 0, 0, 0, 0, 0, 1], span(2, 8), span(9, 15), span(16, 22), span(23, 29), [30, 0, 0, 0, 0, 0, 0],
    ]), 'HR-DATES-20 Nov 2026 starts on Sunday: 6 rows, the 1st under Sunday');
    assert.deepEqual(D.monthGrid({ year: 2026, month: 3 }), gridOf(2026, 3, [
      [0, 0, 0, 0, 0, 0, 1], span(2, 8), span(9, 15), span(16, 22), span(23, 29), [30, 31, 0, 0, 0, 0, 0],
    ]), 'HR-DATES-21 Mar 2026: 31 days starting on Sunday need 6 rows');
    assert.deepEqual(D.monthGrid({ year: 2021, month: 2 }), gridOf(2021, 2, [
      span(1, 7), span(8, 14), span(15, 21), span(22, 28),
    ]), 'HR-DATES-22 Feb 2021 fills exactly 4 rows');
    assert.deepEqual(D.monthGrid({ year: 2024, month: 2 }), gridOf(2024, 2, [
      [0, 0, 0, 1, 2, 3, 4], span(5, 11), span(12, 18), span(19, 25), [26, 27, 28, 29, 0, 0, 0],
    ]), 'HR-DATES-23 Feb 2024 has 29 days in 7 columns');
  });
  test('DD12 all 72 month grids of 2023–2028 match an independent reference (HR-DATES-24)', () => {
    const months = referenceMonths();
    // The reference is checked against facts it does not compute itself.
    assert.equal(months.length, 72, 'HR-DATES-24 reference covers 72 months');
    assert.equal(months.reduce((n, m) => n + m.days, 0), 6 * 365 + 2, 'HR-DATES-24 reference has 2,192 days (2024 and 2028 leap)');
    for (const m of months) {
      assert.equal(m.lead, mondayFirst(sakamoto(m.year, m.month, 1)), `HR-DATES-24 reference lead ${m.year}-${pad2(m.month)} agrees with Sakamoto`);
    }
    const lead = (y, mo) => months.find((m) => m.year === y && m.month === mo).lead;
    assert.equal(lead(2023, 1), 6, 'HR-DATES-24 anchor: 2023-01-01 is a Sunday');
    assert.equal(lead(2024, 2), 3, 'HR-DATES-24 anchor: 2024-02-01 is a Thursday');
    assert.equal(lead(2026, 11), 6, 'HR-DATES-24 anchor: 2026-11-01 is a Sunday');
    assert.equal(lead(2028, 12), 4, 'HR-DATES-24 anchor: 2028-12-01 is a Friday');
    // Every production grid: structure checked property by property, then cell by cell.
    for (const m of months) {
      const grid = D.monthGrid({ year: m.year, month: m.month });
      assertGrid(grid, m, 'HR-DATES-24');
      assert.deepEqual(grid, referenceGrid(m), `HR-DATES-24 ${m.year}-${pad2(m.month)} equals the reference grid`);
    }
    const rows = months.map((m) => Math.ceil((m.lead + m.days) / 7));
    assert.ok(rows.includes(4) && rows.includes(5) && rows.includes(6), 'HR-DATES-24 the range exercises 4-, 5- and 6-row months');
  });
});

describe('Month navigation', () => {
  /** One month at a time, independently of addMonths. */
  const stepMonths = (ref, n) => {
    let { year, month } = ref;
    for (let i = 0; i < Math.abs(n); i++) {
      if (n > 0) { month += 1; if (month > 12) { month = 1; year += 1; } } else { month -= 1; if (month < 1) { month = 12; year -= 1; } }
    }
    return { year, month };
  };
  test('DD13 forward and backward month navigation across years (HR-DATES-25, 26)', () => {
    assert.deepEqual(D.addMonths({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 }, 'HR-DATES-25 Dec → Jan');
    assert.deepEqual(D.addMonths({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 }, 'HR-DATES-25 Jan → Dec');
    assert.deepEqual(D.addMonths({ year: 2026, month: 11 }, -23), { year: 2024, month: 12 }, 'HR-DATES-26 23 months back');
    assert.deepEqual(D.addMonths({ year: 2026, month: 11 }, 0), { year: 2026, month: 11 }, 'HR-DATES-25 zero months');
    for (const start of [{ year: 2026, month: 11 }, { year: 2024, month: 1 }, { year: 2023, month: 12 }]) {
      const frozen = Object.freeze({ ...start });
      for (let n = -30; n <= 30; n++) {
        assert.deepEqual(D.addMonths(frozen, n), stepMonths(start, n), `HR-DATES-${n < 0 ? 26 : 25} ${start.year}-${pad2(start.month)} ${n >= 0 ? '+' : ''}${n}`);
      }
    }
  });
  test('DD14 months compare in calendar order (HR-DATES-27; formatMonth: i18n DT2)', () => {
    const sign = (a, b) => Math.sign(D.compareMonths(a, b));
    assert.equal(sign({ year: 2026, month: 11 }, { year: 2026, month: 12 }), -1, 'HR-DATES-27 earlier month first');
    assert.equal(sign({ year: 2027, month: 1 }, { year: 2026, month: 12 }), 1, 'HR-DATES-27 later year after');
    assert.equal(sign({ year: 2025, month: 12 }, { year: 2026, month: 1 }), -1, 'HR-DATES-27 December before the next January');
    assert.equal(sign({ year: 2026, month: 5 }, { year: 2026, month: 5 }), 0, 'HR-DATES-27 equal months');
    const shuffled = [{ year: 2027, month: 1 }, { year: 2025, month: 12 }, { year: 2026, month: 2 }, { year: 2026, month: 12 }, { year: 2026, month: 1 }];
    assert.deepEqual([...shuffled].sort(D.compareMonths), [
      { year: 2025, month: 12 }, { year: 2026, month: 1 }, { year: 2026, month: 2 }, { year: 2026, month: 12 }, { year: 2027, month: 1 },
    ], 'HR-DATES-27 sorting gives chronological order');
  });
});

describe('Grouping by dream date', () => {
  test('DD15 dreams on the same date are grouped, newest createdAt first (HR-DATES-28)', () => {
    const dreams = deepFreeze([
      makeDream({ id: 'a', createdAt: localISO(2026, 11, 16, 7), dreamDate: '2026-11-10' }),
      makeDream({ id: 'b', createdAt: localISO(2026, 11, 17, 7), dreamDate: '2026-11-10' }),
      makeDream({ id: 'd', createdAt: localISO(2026, 11, 11, 6), dreamDate: '2026-11-10' }),
      makeDream({ id: 'e', createdAt: localISO(2026, 11, 12, 8), dreamDate: '2026-11-12' }),
    ]);
    const groups = D.groupByDreamDate(dreams);
    assert.deepEqual(groups.get('2026-11-10').map((d) => d.id), ['b', 'a', 'd'], 'HR-DATES-28 same date, newest createdAt first');
    assert.deepEqual(groups.get('2026-11-12').map((d) => d.id), ['e'], 'HR-DATES-28 another date is its own group');
    assert.equal(groups.size, 2, 'HR-DATES-28 one group per date');
    assert.equal(groups.get('2026-11-10')[0], dreams[1], 'HR-DATES-28 records are grouped as-is (same objects, not copies)');
  });
  test('DD16 a legacy record is grouped on the local day of its createdAt (HR-DATES-29; zones: DZ)', () => {
    const dreams = deepFreeze([
      makeDream({ id: 'a', createdAt: localISO(2026, 11, 16, 7), dreamDate: '2026-11-10' }),
      makeLegacyDream({ id: 'c', createdAt: localISO(2026, 11, 12, 23, 50) }),
      makeDream({ id: 'f', createdAt: localISO(2026, 11, 13, 9), dreamDate: '2026-11-12' }),
    ]);
    const groups = D.groupByDreamDate(dreams);
    assert.deepEqual(groups.get('2026-11-12').map((d) => d.id), ['f', 'c'],
      'HR-DATES-29 the 23:50 legacy record joins its local day, ordered by createdAt with a dated record');
    assert.deepEqual([...groups.keys()], ['2026-11-10', '2026-11-12'], 'HR-DATES-29 no group for the UTC day');
  });
});

/**
 * Runs in a child process with an explicit TZ (see tests/helpers/timezones.js). Self-contained:
 * it loads the production module and the fixtures itself and returns plain JSON.
 */
function dateProbe({ fixtures, instants }) {
  const D = require('@/utils/dreamDates');
  const { localISO, makeDream, makeLegacyDream } = require(fixtures);
  const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);
  const groups = D.groupByDreamDate([
    makeDream({ id: 'a', createdAt: localISO(2026, 11, 16, 7), dreamDate: '2026-11-10' }),
    makeDream({ id: 'b', createdAt: localISO(2026, 11, 17, 7), dreamDate: '2026-11-10' }),
    makeLegacyDream({ id: 'c', createdAt: localISO(2026, 11, 12, 23, 50) }),
  ]);
  const grids = [];
  for (let year = 2023; year <= 2028; year++) for (let month = 1; month <= 12; month++) grids.push(D.monthGrid({ year, month }));
  return {
    addDays: [D.addDays('2026-03-08', 1), D.addDays('2026-03-09', -1), D.addDays('2026-11-01', 1), D.addDays('2026-11-02', -1),
      D.addDays('2026-03-29', -1), D.addDays('2026-03-29', 1), D.addDays('2026-10-25', 1), D.addDays('2026-10-26', -1)],
    afterMidnight: [D.todayKey(local(2026, 11, 17, 0, 1)), D.yesterdayKey(local(2026, 11, 17, 0, 1))],
    beforeMidnight: D.todayKey(local(2026, 11, 17, 23, 59)),
    dstWallClock: [D.todayKey(local(2026, 3, 8, 0, 30)), D.todayKey(local(2026, 3, 8, 2, 30)), D.todayKey(local(2026, 3, 8, 23, 59)),
      D.todayKey(local(2026, 11, 1, 1, 30)), D.todayKey(local(2026, 3, 29, 2, 30)), D.todayKey(local(2026, 10, 25, 2, 30))],
    yesterdayAfterDst: [D.yesterdayKey(local(2026, 3, 9, 0, 30)), D.yesterdayKey(local(2026, 11, 2, 0, 30)),
      D.yesterdayKey(local(2026, 3, 30, 0, 30)), D.yesterdayKey(local(2026, 10, 26, 0, 30))],
    localDay: [D.localDateKeyFromISO(localISO(2026, 11, 16, 23, 30)), D.localDateKeyFromISO(localISO(2026, 11, 17, 0, 15)),
      D.localDateKeyFromISO(localISO(2026, 3, 8, 23, 30)), D.localDateKeyFromISO(localISO(2026, 11, 1, 0, 15))],
    effective: [D.effectiveDreamDate(makeLegacyDream({ id: 'x', createdAt: localISO(2026, 11, 17, 0, 15) })),
      D.effectiveDreamDate(makeLegacyDream({ id: 'y', createdAt: localISO(2026, 3, 8, 23, 59) })),
      D.effectiveDreamDate(makeLegacyDream({ id: 'z', createdAt: localISO(2026, 10, 25, 0, 30) })),
      D.effectiveDreamDate(makeDream({ id: 'w', createdAt: localISO(2026, 11, 17, 0, 15), dreamDate: '2026-10-20' }))],
    grouped: [...groups].map(([key, list]) => [key, list.map((d) => d.id)]),
    instants: instants.map((at) => [D.localDateKeyFromISO(new Date(at).toISOString()), D.todayKey(new Date(at))]),
    grids,
  };
}

/** Instants just either side of local midnight in each matrix zone, plus every DST probe. */
const MATRIX_INSTANTS = [
  ...[[2026, 10, 16, 9, 59], [2026, 10, 16, 10, 0], [2026, 10, 17, 10, 59], [2026, 10, 17, 11, 0], [2026, 10, 16, 15, 59], [2026, 10, 16, 16, 0],
    [2026, 10, 17, 4, 59], [2026, 10, 17, 5, 0], [2026, 10, 16, 22, 59], [2026, 10, 16, 23, 0], [2026, 10, 16, 23, 59], [2026, 10, 17, 0, 0],
    [2026, 2, 8, 4, 59], [2026, 2, 8, 5, 0], [2026, 10, 1, 3, 59], [2026, 10, 1, 4, 0], [2026, 2, 28, 22, 59], [2026, 2, 28, 23, 0],
    [2026, 9, 24, 21, 59], [2026, 9, 24, 22, 0], [2024, 1, 28, 23, 59], [2024, 1, 29, 0, 0]]
    .map(([y, mo, d, h, mi]) => Date.UTC(y, mo, d, h, mi)),
  ...PROBES.map((p) => p.at),
];

describe('Time-zone matrix', () => {
  for (const zone of TIME_ZONES) {
    test(`DZ ${zone}: dates, effective dates, grouping and grids (HR-DATES-07, 08, 09, 10, 13, 14, 24, 29)`, (t) => {
      const result = runInTimeZone(zone, dateProbe, {
        preload: [repo('tests', 'helpers', 'register.js')],
        input: { fixtures: repo('tests', 'fixtures', 'dreams.js'), instants: MATRIX_INSTANTS },
        label: 'HR-DATES time-zone matrix',
      });
      t.diagnostic(`${zone} → ${result.resolvedZone}; offsets (min east of UTC): ${result.offsets.map((o) => o.minutes).join(', ')}`);
      const v = result.value;
      const at = `[${zone}]`;
      assert.deepEqual(v.addDays, ['2026-03-09', '2026-03-08', '2026-11-02', '2026-11-01', '2026-03-28', '2026-03-30', '2026-10-26', '2026-10-25'],
        `HR-DATES-07 ${at} day arithmetic on DST transition days`);
      assert.deepEqual(v.afterMidnight, ['2026-11-17', '2026-11-16'], `HR-DATES-08 ${at} today/yesterday just after local midnight`);
      assert.equal(v.beforeMidnight, '2026-11-17', `HR-DATES-09 ${at} today just before local midnight`);
      assert.deepEqual(v.dstWallClock, ['2026-03-08', '2026-03-08', '2026-03-08', '2026-11-01', '2026-03-29', '2026-10-25'],
        `HR-DATES-08/09 ${at} local times on spring-forward and fall-back days, including the skipped and repeated hours`);
      assert.deepEqual(v.yesterdayAfterDst, ['2026-03-08', '2026-11-01', '2026-03-29', '2026-10-25'], `HR-DATES-10 ${at} yesterday across DST changes`);
      assert.deepEqual(v.localDay, ['2026-11-16', '2026-11-17', '2026-03-08', '2026-11-01'], `HR-DATES-13 ${at} local day of a timestamp`);
      assert.deepEqual(v.effective, ['2026-11-17', '2026-03-08', '2026-10-25', '2026-10-20'], `HR-DATES-14 ${at} legacy createdAt fallback; dreamDate wins`);
      assert.deepEqual(v.grouped, [['2026-11-10', ['b', 'a']], ['2026-11-12', ['c']]], `HR-DATES-29 ${at} legacy record on its local day`);
      MATRIX_INSTANTS.forEach((ms, i) => {
        const expected = zonedDateKey(ms, zone);
        const iso = new Date(ms).toISOString();
        assert.deepEqual(v.instants[i], [expected, expected], `HR-DATES-13 ${at} ${iso} is local day ${expected} (Intl reference)`);
      });
      referenceMonths().forEach((m, i) => assert.deepEqual(v.grids[i], referenceGrid(m), `HR-DATES-24 ${at} ${m.year}-${pad2(m.month)} grid`));
    });
  }
});
