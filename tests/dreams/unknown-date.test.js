// Phase 3.1.4: the Unknown Date policy for stored records whose date cannot be determined.
// A valid stored dreamDate wins; otherwise the local day of a valid createdAt; otherwise the date
// is unknown (null): never today, never rewritten, never a calendar entry or a counted day.
// Pure domain functions and display models only: these tests do not render screens (the Edit
// date field, card footers and the date picker are device-validated, MR-33).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { CARDS, localISO, makeDream, makeLegacyDream } = require('../fixtures/dreams');
const D = require('@/utils/dreamDates');
const { isValidTimestamp } = require('@/utils/dates');
const { toDreamView, toDreamViews } = require('@/utils/dreamView');
const { dreamStats } = require('@/utils/stats');
const { applyDreamEdit } = require('@/utils/dreamEdit');

const UNKNOWN = makeDream({ id: 'unknown', createdAt: 'not a date', dreamDate: '2023-02-30', card: CARDS.epic });
const NO_DATES = makeDream({ id: 'no-dates', createdAt: '', dreamDate: undefined });

describe('Effective dream date', () => {
  test('UD1 a valid dreamDate wins; else the local day of a valid createdAt; else unknown (null), never today', () => {
    const early = localISO(2026, 11, 17, 0, 15);
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'a', createdAt: early, dreamDate: '2026-10-20' })), '2026-10-20');
    assert.equal(D.effectiveDreamDate(makeLegacyDream({ id: 'b', createdAt: early })), '2026-11-17', 'legacy: local day, not the UTC date');
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'c', createdAt: early, dreamDate: '2026-13-01' })), '2026-11-17', 'invalid dreamDate falls back to createdAt');
    assert.equal(D.effectiveDreamDate(UNKNOWN), null, 'both invalid: unknown');
    assert.equal(D.effectiveDreamDate(NO_DATES), null);
    assert.equal(D.effectiveDreamDate({ createdAt: 17 }), null, 'a non-string createdAt is unknown');
    assert.notEqual(D.effectiveDreamDate(UNKNOWN), D.todayKey(), 'today is never substituted');
    assert.equal(UNKNOWN.createdAt, 'not a date', 'the stored record is untouched');
  });

  test('UD2 formatDreamDay shows the localized Unknown Date and formats valid days unchanged', () => {
    assert.equal(D.formatDreamDay(null, 'en', D.formatKeyLong), 'Unknown Date');
    assert.equal(D.formatDreamDay(null, 'zh-Hans', D.formatKeyLong), '日期未知');
    assert.equal(D.formatDreamDay('2026-12-01', 'en', D.formatKeyLong), D.formatKeyLong('2026-12-01', 'en'));
    assert.equal(D.formatDreamDay('2026-12-01', 'zh-Hans', D.formatKeyCardShort), D.formatKeyCardShort('2026-12-01', 'zh-Hans'));
  });

  test('UD3 isValidTimestamp accepts real timestamps only', () => {
    assert.equal(isValidTimestamp('2026-11-17T09:00:00.000Z'), true);
    for (const bad of ['not a date', '', null, undefined, 17]) assert.equal(isValidTimestamp(bad), false, JSON.stringify(bad));
  });
});

describe('Calendar, cards and statistics', () => {
  test('UD4 Unknown Dates create no calendar entry; known days are grouped as before', () => {
    const known = makeDream({ id: 'k', createdAt: localISO(2026, 11, 20, 9), dreamDate: '2026-11-19' });
    const legacy = makeLegacyDream({ id: 'l', createdAt: localISO(2026, 11, 19, 23, 50) });
    const groups = D.groupByDreamDate([UNKNOWN, known, NO_DATES, legacy]);
    assert.deepEqual([...groups.keys()], ['2026-11-19']);
    assert.deepEqual(groups.get('2026-11-19').map((d) => d.id), ['k', 'l']);
    const views = toDreamViews([UNKNOWN, known], 'en');
    const viewGroups = D.groupByDreamDate(views);
    assert.deepEqual([...viewGroups.keys()], ['2026-11-19'], 'the same for display models');
  });

  test('UD5 a card view of an Unknown Date record renders without inventing a date; everything else is unchanged', () => {
    const view = toDreamView(UNKNOWN, 3, 'en');
    assert.equal(view.dreamDate, null);
    assert.equal(view.rarity, 'epic');
    assert.equal(view.createdAt, 'not a date');
    assert.equal(view.text, UNKNOWN.text);
    const valid = toDreamView(makeDream({ id: 'v', createdAt: localISO(2026, 11, 20, 9), dreamDate: '2026-11-19' }), 1, 'en');
    assert.equal(valid.dreamDate, '2026-11-19');
  });

  test('UD6 unreadable timestamps never count as a recorded day; valid-date statistics are unchanged', () => {
    const now = new Date(2026, 10, 20, 12);
    const valid = [
      makeDream({ id: 'v1', createdAt: localISO(2026, 11, 20, 8) }),
      makeDream({ id: 'v2', createdAt: localISO(2026, 11, 19, 8) }),
    ];
    const base = dreamStats(valid, now);
    const withUnknown = dreamStats([...valid, UNKNOWN, NO_DATES], now);
    assert.equal(withUnknown.total, base.total + 2, 'the dream count still counts every record');
    assert.equal(withUnknown.streak, base.streak);
    assert.deepEqual(withUnknown.week, base.week);
    assert.equal(withUnknown.thisWeek, base.thisWeek);
    assert.equal(base.streak, 2);
  });
});

describe('Editing dates', () => {
  test('UD7 an unrelated edit keeps the stored date fields exactly; only an explicit date writes dreamDate', () => {
    const edited = applyDreamEdit(UNKNOWN, { text: 'Only the text.' });
    assert.equal(edited.dreamDate, '2023-02-30', 'an invalid stored dreamDate is not rewritten');
    assert.equal(edited.createdAt, 'not a date');
    assert.equal('dreamDate' in applyDreamEdit(NO_DATES, { text: 'Still no date.' }), false, 'no date is added');
    const corrected = applyDreamEdit(UNKNOWN, { text: 'Dated now.', dreamDate: '2026-11-01' });
    assert.equal(corrected.dreamDate, '2026-11-01');
    assert.equal(corrected.createdAt, 'not a date', 'createdAt is never rewritten');
    assert.equal(D.effectiveDreamDate(corrected), '2026-11-01');
    assert.deepEqual(corrected.card, UNKNOWN.card, 'card and rarity unchanged');
  });
});

// ---------------------------------------------------------------------------------------------
// Date-integrity follow-up (Phase 3.1.4): JavaScript's Date parser accepts and silently
// normalizes values no Dream Oasis version ever wrote (2026-02-30T… becomes March 2, "0"
// becomes 2000). A stored createdAt counts as a timestamp only in the exact form every version
// wrote (Date#toISOString: YYYY-MM-DDTHH:mm:ss.sssZ) and only if it is a real instant.
// ---------------------------------------------------------------------------------------------

describe('Strict timestamp validation (date-integrity follow-up)', () => {
  const { localDateKeyFromISO } = D;
  const normalizedByDate = ['2026-02-30T10:00:00.000Z', '2026-02-30', '0', '2026-04-31T00:00:00.000Z', '2026-13-01T00:00:00.000Z',
    '2026-11-17T24:00:00.000Z', '2026-11-17T10:60:00.000Z', '2023-02-29T12:00:00.000Z', 'December 1, 2026', '1700000000000',
    '2026-11-17', '2026-11-17T10:00:00Z', '2026-11-17T10:00:00.000+01:00', ' 2026-11-17T10:00:00.000Z', '2026-11-17T10:00:00.000z'];

  test('UD8 impossible dates and strings that Date parsing would silently accept or normalize are not timestamps', () => {
    for (const bad of normalizedByDate) {
      assert.equal(isValidTimestamp(bad), false, JSON.stringify(bad));
      assert.equal(localDateKeyFromISO(bad), null, `${JSON.stringify(bad)}: no local day`);
    }
  });

  test('UD9 every timestamp a Dream Oasis version wrote is accepted, including leap days, with its local day', () => {
    for (const ok of ['2023-11-14T22:13:20.000Z', '2024-02-29T12:00:00.000Z', '2000-02-29T00:00:00.000Z', new Date().toISOString(), localISO(2026, 3, 8, 23, 59)]) {
      assert.equal(isValidTimestamp(ok), true, ok);
    }
    assert.equal(localDateKeyFromISO(localISO(2026, 11, 17, 0, 15)), '2026-11-17', 'local day, not the UTC date');
    assert.equal(localDateKeyFromISO(localISO(2026, 3, 8, 23, 59)), '2026-03-08');
    assert.equal(localDateKeyFromISO(localISO(2024, 2, 29, 23, 30)), '2024-02-29', 'leap day kept');
  });

  test('UD10 a normalizable createdAt never becomes an effective date: Unknown Date, stored value unchanged', () => {
    const d = makeDream({ id: 'feb30', createdAt: '2026-02-30T10:00:00.000Z', dreamDate: undefined });
    assert.equal(D.effectiveDreamDate(d), null, 'not March 2');
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'zero', createdAt: '0', dreamDate: undefined })), null, 'not January 1, 2000');
    assert.deepEqual([...D.groupByDreamDate([d]).keys()], [], 'no calendar entry');
    assert.equal(d.createdAt, '2026-02-30T10:00:00.000Z');
    assert.equal(D.effectiveDreamDate(makeDream({ id: 'kept', createdAt: '2026-02-30T10:00:00.000Z', dreamDate: '2026-02-28' })), '2026-02-28',
      'a valid stored dreamDate still wins');
  });

  test('UD11 normalizable timestamps are not counted by the existing date statistics', () => {
    const now = new Date(2026, 2, 3, 12); // 3 March 2026: "2026-02-30" would normalize to 2 March
    const valid = [makeDream({ id: 'v', createdAt: localISO(2026, 3, 3, 8) })];
    const bogus = [makeDream({ id: 'feb30', createdAt: '2026-02-30T10:00:00.000Z' })];
    const base = dreamStats(valid, now);
    const withBogus = dreamStats([...valid, ...bogus], now);
    assert.equal(withBogus.total, 2, 'the record still counts as a dream');
    assert.equal(withBogus.thisWeek, base.thisWeek, 'not counted this week');
    assert.equal(withBogus.streak, base.streak, 'no invented streak day');
    assert.deepEqual(withBogus.week, base.week);
  });
});

describe('Date picker confirmation rule (date-integrity follow-up)', () => {
  test('UD12 only an explicit, valid, non-future selection can be confirmed; nothing is substituted', () => {
    const now = new Date(2026, 10, 20, 12);
    assert.equal(D.confirmableDate(null, now), null, 'no selection: nothing to confirm');
    assert.equal(D.confirmableDate('2026-11-21', now), null, 'tomorrow is refused, not replaced by today');
    assert.equal(D.confirmableDate('2026-02-30', now), null, 'an impossible date is refused');
    assert.equal(D.confirmableDate('garbage', now), null);
    assert.equal(D.confirmableDate('2026-11-20', now), '2026-11-20', 'today is allowed');
    assert.equal(D.confirmableDate('2024-02-29', now), '2024-02-29');
  });

  test('UD13 the picker opens with a selection only for a valid, selectable existing date', () => {
    const now = new Date(2026, 10, 20, 12);
    assert.equal(D.initialPickerDate('2026-11-19', now), '2026-11-19', 'a valid date stays selected (Record and Edit as before)');
    assert.equal(D.initialPickerDate(null, now), null, 'Unknown Date: no day selected');
    assert.equal(D.initialPickerDate('2026-11-25', now), null, 'a date that became future: no day selected');
    assert.equal(D.initialPickerDate('2026-02-30', now), null, 'an invalid date: no day selected');
  });
});
