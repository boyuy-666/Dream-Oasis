// Phase 3.0.4.3: mood catalogue, selection, validation, stored-record reading, labels and views
// (src/data/moods.ts, src/utils/moodSelection.ts, src/utils/dreamView.ts).
// Migrates HR-MOODS-01…31, 41, 42, 45 and 46 (docs/historical-regression/check-mapping.tsv);
// every assertion message starts with its HR identifier. Mood checks that go through editing
// (HR-MOODS-32…40, 47) belong to 3.0.4.4 and card generation (HR-MOODS-43, 44) to 3.0.4.7.
// Expected catalogue values are written out here, never read from the catalogue under test.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { makeDream, makeLegacyDream, deepFreeze, CARDS } = require('../fixtures/dreams');
const { MOODS, PRIMARY_MOODS, MORE_MOODS, DEFAULT_MOODS, MAX_MOODS } = require('@/data/moods');
const M = require('@/utils/moodSelection');
const { toDreamViews } = require('@/utils/dreamView');

/** The approved catalogue: [stored key, English label], in display order. */
const EXPECTED_PRIMARY = [['peaceful', 'Peaceful'], ['joyful', 'Joyful'], ['curious', 'Curious'], ['anxious', 'Anxious'], ['scared', 'Scared']];
const EXPECTED_MORE = [
  ['eerie', 'Eerie'], ['sad', 'Sad'], ['excited', 'Excited'], ['confused', 'Confused'], ['angry', 'Angry'],
  ['nostalgic', 'Nostalgic'], ['relieved', 'Relieved'], ['lonely', 'Lonely'], ['helpless', 'Helpless'],
  ['embarrassed', 'Embarrassed'], ['loved', 'Loved'], ['overwhelmed', 'Overwhelmed'], ['guilty', 'Guilty'],
];
const EXPECTED_ALL = [...EXPECTED_PRIMARY, ...EXPECTED_MORE];
const EXPECTED_LABEL = Object.fromEntries(EXPECTED_ALL);
/** Keys stored by versions before the five newest moods were added. */
const LEGACY_KEYS = ['peaceful', 'joyful', 'curious', 'anxious', 'eerie', 'sad', 'excited', 'confused', 'angry', 'nostalgic', 'scared', 'relieved', 'lonely'];
const NEWEST_KEYS = ['helpless', 'embarrassed', 'loved', 'overwhelmed', 'guilty'];
const NOT_ARRAYS = ['sad', undefined, null, 3, { 0: 'sad', length: 1 }];

const pairs = (list) => list.map((m) => [m.key, m.label]);
const frozen = (...moods) => Object.freeze(moods);

describe('Mood catalogue', () => {
  test('MS1 the five always-visible moods, in order (HR-MOODS-01)', () => {
    assert.deepEqual(pairs(PRIMARY_MOODS), EXPECTED_PRIMARY, 'HR-MOODS-01 Peaceful, Joyful, Curious, Anxious, Scared');
  });
  test('MS2 the thirteen More moods, in order; newest keys exact; removed options stay removed (HR-MOODS-02, 03, 04)', () => {
    assert.deepEqual(pairs(MORE_MOODS), EXPECTED_MORE, 'HR-MOODS-02 More moods and labels, with Eerie first');
    assert.deepEqual(MORE_MOODS.slice(-5).map((m) => m.key), NEWEST_KEYS, 'HR-MOODS-03 the five newest keys');
    for (const m of MOODS) {
      assert.doesNotMatch(`${m.key} ${m.label}`, /amaz|awe/i, `HR-MOODS-04 ${m.key}: Amazed / Awe are not reintroduced`);
    }
    for (const removed of ['amazed', 'awe']) assert.equal(M.isMood(removed), false, `HR-MOODS-04 ${removed} is not supported`);
  });
  test('MS3 exactly 18 unique supported moods: the visible five, then the More thirteen (HR-MOODS-05)', () => {
    assert.equal(MOODS.length, 18, 'HR-MOODS-05 18 moods');
    assert.deepEqual(pairs(MOODS), EXPECTED_ALL, 'HR-MOODS-05 the catalogue is exactly the approved list');
    assert.equal(new Set(MOODS.map((m) => m.key)).size, 18, 'HR-MOODS-05 unique keys');
    assert.equal(new Set(MOODS.map((m) => m.label)).size, 18, 'HR-MOODS-05 unique labels');
  });
  test('MS4 every previously stored key is still supported, and every mood can be saved alone (HR-MOODS-06, 07)', () => {
    for (const k of LEGACY_KEYS) assert.equal(M.isMood(k), true, `HR-MOODS-06 stored key ${k} is still supported`);
    for (const [k] of EXPECTED_ALL) {
      assert.equal(M.moodSelectionError(frozen(k)), null, `HR-MOODS-07 ${k} alone is a valid saved selection`);
      assert.doesNotThrow(() => M.assertValidMoods(frozen(k)), `HR-MOODS-07 ${k} passes the store assertion`);
    }
    for (const v of ['Peaceful', 'happy', '', ' sad', null, undefined, 1]) assert.equal(M.isMood(v), false, `HR-MOODS-06 ${String(v)} is not a mood`);
  });
  test('MS5 a new form starts with no feeling selected; at most three (HR-MOODS-08)', () => {
    assert.deepEqual(DEFAULT_MOODS, [], 'HR-MOODS-08 DEFAULT_MOODS is empty (never Peaceful)');
    assert.equal(MAX_MOODS, 3, 'HR-MOODS-08 MAX_MOODS is 3');
  });
});

describe('Selecting moods', () => {
  test('MS6 the first choice becomes primary; later choices append in selection order, from either list (HR-MOODS-09, 10, 11)', () => {
    let r = M.toggleMood(frozen(), 'peaceful');
    assert.deepEqual(r, { moods: ['peaceful'], outcome: 'added' }, 'HR-MOODS-09 first selection from empty becomes primary');
    r = M.toggleMood(Object.freeze(r.moods), 'eerie');
    assert.deepEqual(r, { moods: ['peaceful', 'eerie'], outcome: 'added' }, 'HR-MOODS-10 a second mood is appended');
    r = M.toggleMood(Object.freeze(r.moods), 'sad');
    assert.deepEqual(r, { moods: ['peaceful', 'eerie', 'sad'], outcome: 'added' }, 'HR-MOODS-11 a More mood is appended third');
    assert.deepEqual(M.toggleMood(frozen('guilty'), 'joyful').moods, ['guilty', 'joyful'], 'HR-MOODS-10 selection order, not catalogue order');
  });
  test('MS7 a fourth choice is refused and nothing is replaced (HR-MOODS-12)', () => {
    const full = frozen('peaceful', 'eerie', 'sad');
    for (const [k] of EXPECTED_ALL.filter(([key]) => !full.includes(key))) {
      assert.deepEqual(M.toggleMood(full, k), { moods: ['peaceful', 'eerie', 'sad'], outcome: 'limit' }, `HR-MOODS-12 ${k} is refused at the limit`);
    }
  });
  test('MS8 removing promotes the next primary, keeps order, and may empty the form (HR-MOODS-13, 14, 16)', () => {
    const full = frozen('peaceful', 'eerie', 'sad');
    assert.deepEqual(M.toggleMood(full, 'peaceful'), { moods: ['eerie', 'sad'], outcome: 'removed' }, 'HR-MOODS-13 removing the primary promotes the next');
    assert.deepEqual(M.toggleMood(full, 'eerie'), { moods: ['peaceful', 'sad'], outcome: 'removed' }, 'HR-MOODS-14 removing the middle keeps order');
    assert.deepEqual(M.toggleMood(full, 'sad'), { moods: ['peaceful', 'eerie'], outcome: 'removed' }, 'HR-MOODS-14 removing the last keeps order');
    assert.deepEqual(M.toggleMood(frozen('curious'), 'curious'), { moods: [], outcome: 'removed' }, 'HR-MOODS-16 the last mood can be removed');
  });
  test('MS9 toggling never mutates or returns its input (HR-MOODS-15)', () => {
    for (const selected of [[], ['curious'], ['peaceful', 'eerie'], ['peaceful', 'eerie', 'sad']]) {
      const input = frozen(...selected);
      for (const [k] of EXPECTED_ALL) {
        const r = M.toggleMood(input, k); // a write to the frozen input would throw
        assert.deepEqual(input, selected, `HR-MOODS-15 [${selected}] unchanged after toggling ${k}`);
        assert.notEqual(r.moods, input, `HR-MOODS-15 [${selected}] + ${k} returns a new array`);
      }
    }
  });
  test('MS10 sameMoods compares order-sensitively (HR-MOODS-31)', () => {
    assert.equal(M.sameMoods(frozen('sad', 'eerie'), frozen('sad', 'eerie')), true, 'HR-MOODS-31 same moods, same order');
    assert.equal(M.sameMoods(frozen('sad', 'eerie'), frozen('eerie', 'sad')), false, 'HR-MOODS-31 a different primary is a change');
    assert.equal(M.sameMoods(frozen('sad'), frozen('sad', 'eerie')), false, 'HR-MOODS-31 different lengths');
    assert.equal(M.sameMoods(frozen('sad', 'eerie'), frozen('sad')), false, 'HR-MOODS-31 different lengths, other way round');
    assert.equal(M.sameMoods(frozen(), frozen()), true, 'HR-MOODS-31 two empty selections');
  });
});

describe('Validation: unsaved form versus saved record', () => {
  test('MS11 an unsaved form may hold zero to three supported, unique moods (HR-MOODS-17)', () => {
    for (const sel of [[], ['sad'], ['sad', 'guilty'], ['sad', 'guilty', 'loved']]) {
      assert.equal(M.formMoodError(frozen(...sel)), null, `HR-MOODS-17 form allows [${sel}]`);
    }
  });
  test('MS12 the form still rejects four, duplicates, unsupported values and non-arrays (HR-MOODS-18)', () => {
    assert.notEqual(M.formMoodError(frozen('sad', 'guilty', 'loved', 'eerie')), null, 'HR-MOODS-18 four moods');
    assert.notEqual(M.formMoodError(frozen('sad', 'sad')), null, 'HR-MOODS-18 a duplicate');
    assert.notEqual(M.formMoodError(frozen('nope')), null, 'HR-MOODS-18 an unsupported value');
    for (const v of NOT_ARRAYS) assert.notEqual(M.formMoodError(v), null, `HR-MOODS-18 non-array ${String(v)}`);
  });
  test('MS13 a saved record needs one to three; an empty selection is reported with EMPTY_MOODS_ERROR (HR-MOODS-19, 20)', () => {
    for (const sel of [['peaceful'], ['sad', 'lonely'], ['sad', 'lonely', 'angry']]) {
      assert.equal(M.moodSelectionError(frozen(...sel)), null, `HR-MOODS-19 [${sel}] can be saved`);
    }
    assert.equal(M.moodSelectionError(frozen()), M.EMPTY_MOODS_ERROR, 'HR-MOODS-20 an empty selection gives the EMPTY_MOODS_ERROR sentinel');
    assert.equal(M.formMoodError(frozen()), null, 'HR-MOODS-20 the same empty selection is fine while editing the form');
  });
  test('MS14 a saved record rejects four, duplicates, unsupported values and non-arrays, with a different error (HR-MOODS-21, 22, 23)', () => {
    const cases = [
      ['HR-MOODS-21 four moods', frozen('sad', 'lonely', 'angry', 'eerie')],
      ['HR-MOODS-22 a duplicate', frozen('sad', 'sad')],
      ['HR-MOODS-22 a duplicate among three', frozen('sad', 'eerie', 'sad')],
      ['HR-MOODS-23 an unsupported value', frozen('sad', 'happy')],
      ...NOT_ARRAYS.map((v) => [`HR-MOODS-23 non-array ${String(v)}`, v]),
    ];
    for (const [id, value] of cases) {
      const error = M.moodSelectionError(value);
      assert.equal(typeof error, 'string', `${id} is rejected`);
      assert.notEqual(error, M.EMPTY_MOODS_ERROR, `${id} is not reported as an empty selection`);
    }
  });
  test('MS15 the store assertion accepts one to three and throws for anything else (HR-MOODS-24)', () => {
    for (const sel of [['guilty'], ['guilty', 'loved'], ['guilty', 'loved', 'sad']]) {
      assert.doesNotThrow(() => M.assertValidMoods(frozen(...sel)), `HR-MOODS-24 [${sel}] passes`);
    }
    assert.throws(() => M.assertValidMoods(frozen()), (e) => e.message === M.EMPTY_MOODS_ERROR, 'HR-MOODS-24 empty throws EMPTY_MOODS_ERROR');
    for (const bad of [frozen('a', 'b', 'c', 'd'), frozen('sad', 'sad'), frozen('nope'), 'sad', undefined]) {
      assert.throws(() => M.assertValidMoods(bad), `HR-MOODS-24 ${JSON.stringify(bad)} throws`);
    }
  });
});

describe('Reading stored records (effectiveMoods)', () => {
  test('MS16 legacy records read as [mood]; modern records read their ordered moods, preferred over mood (HR-MOODS-25, 26)', () => {
    assert.deepEqual(M.effectiveMoods(deepFreeze({ mood: 'eerie' })), ['eerie'], 'HR-MOODS-25 legacy {mood} reads as [mood]');
    assert.deepEqual(M.effectiveMoods(deepFreeze({ mood: 'curious', moods: ['curious', 'nostalgic'] })), ['curious', 'nostalgic'], 'HR-MOODS-26 modern record reads moods in order');
    assert.deepEqual(M.effectiveMoods(deepFreeze({ mood: 'joyful', moods: ['sad', 'angry'] })), ['sad', 'angry'], 'HR-MOODS-26 valid moods win over a different mood');
  });
  test('MS17 with no valid modern moods, a supported legacy mood is used (HR-MOODS-27)', () => {
    for (const moods of [[], ['x', 'y'], [null, 7], 'sad', null, undefined]) {
      assert.deepEqual(M.effectiveMoods(deepFreeze({ mood: 'curious', moods })), ['curious'], `HR-MOODS-27 moods ${JSON.stringify(moods)} falls back to mood`);
    }
  });
  test('MS18 malformed moods are cleaned (unsupported and duplicates dropped, capped at three) without touching the record (HR-MOODS-28)', () => {
    const record = deepFreeze({ mood: 'joyful', moods: ['x', 'sad', 'sad', 'angry', 'eerie', 'lonely'] });
    const before = JSON.stringify(record);
    const result = M.effectiveMoods(record);
    assert.deepEqual(result, ['sad', 'angry', 'eerie'], 'HR-MOODS-28 unsupported and duplicate values dropped, first three kept in order');
    assert.equal(JSON.stringify(record), before, 'HR-MOODS-28 the stored record is not rewritten');
    assert.notEqual(result, record.moods, 'HR-MOODS-28 a new array, not the stored one');
    assert.deepEqual(M.effectiveMoods(deepFreeze({ mood: 'sad', moods: ['loved', 'Loved', 'loved'] })), ['loved'], 'HR-MOODS-28 duplicates and wrong case dropped');
  });
  test('MS19 a record with no supported mood reads as empty, never as an invented mood (HR-MOODS-29)', () => {
    for (const record of [{ mood: 'bogus' }, {}, { mood: 'Peaceful' }, { mood: 42, moods: [null, 'nope'] }, { mood: '', moods: [] }]) {
      assert.deepEqual(M.effectiveMoods(deepFreeze(record)), [], `HR-MOODS-29 ${JSON.stringify(record)} reads as []`);
    }
  });
});

describe('Mood labels and dream views', () => {
  test('MS20 moodLabel: approved English labels; unknown values title-cased, never another mood; empty is Unknown (HR-MOODS-30)', () => {
    for (const [k, label] of EXPECTED_ALL) assert.equal(M.moodLabel(k), label, `HR-MOODS-30 ${k}`);
    assert.equal(M.moodLabel('wistful'), 'Wistful', 'HR-MOODS-30 an unknown key shows itself, not Curious');
    assert.equal(M.moodLabel(''), 'Unknown', 'HR-MOODS-30 an empty value is Unknown');
  });
  test('MS21 views show a legacy record as one emotion and label every mood in English, in order (HR-MOODS-41, 42)', () => {
    const dreams = deepFreeze([
      makeLegacyDream({ id: 'legacy', createdAt: '2026-11-01T07:00:00.000Z', mood: 'curious' }),
      makeDream({ id: 'three', createdAt: '2026-11-02T07:00:00.000Z', mood: 'sad', moods: ['sad', 'excited', 'lonely'] }),
      makeDream({ id: 'newest-a', createdAt: '2026-11-03T07:00:00.000Z', mood: 'helpless', moods: ['helpless', 'embarrassed', 'loved'], card: CARDS.rare }),
      makeDream({ id: 'newest-b', createdAt: '2026-11-04T07:00:00.000Z', mood: 'overwhelmed', moods: ['overwhelmed', 'guilty'], card: CARDS.epic }),
    ]);
    const before = JSON.stringify(dreams);
    const byId = Object.fromEntries(toDreamViews(dreams).map((v) => [v.id, v]));
    assert.deepEqual([byId.legacy.emotion, byId.legacy.emotions], ['Curious', ['Curious']], 'HR-MOODS-41 a legacy record shows its single emotion');
    assert.deepEqual([byId.three.emotion, byId.three.emotions], ['Sad', ['Sad', 'Excited', 'Lonely']], 'HR-MOODS-42 three moods, primary first');
    assert.deepEqual(byId['newest-a'].emotions, NEWEST_KEYS.slice(0, 3).map((k) => EXPECTED_LABEL[k]), 'HR-MOODS-42 Helpless, Embarrassed, Loved');
    assert.deepEqual(byId['newest-b'].emotions, NEWEST_KEYS.slice(3).map((k) => EXPECTED_LABEL[k]), 'HR-MOODS-42 Overwhelmed, Guilty');
    assert.equal(JSON.stringify(dreams), before, 'HR-MOODS-41/42 views never change the stored records');
  });
  test('MS22 an unreadable stored mood shows its own value; a missing one shows Unknown (HR-MOODS-45, 46)', () => {
    const dreams = deepFreeze([
      makeLegacyDream({ id: 'unknown', createdAt: '2026-11-01T07:00:00.000Z', mood: 'wistful' }),
      makeDream({ id: 'unknown-modern', createdAt: '2026-11-02T07:00:00.000Z', mood: 'wistful', moods: ['nope', 'happy'] }),
      makeDream({ id: 'missing', createdAt: '2026-11-03T07:00:00.000Z', mood: undefined, moods: undefined }),
      makeDream({ id: 'empty', createdAt: '2026-11-04T07:00:00.000Z', mood: '', moods: [] }),
    ]);
    const before = JSON.stringify(dreams);
    const byId = Object.fromEntries(toDreamViews(dreams).map((v) => [v.id, v]));
    assert.deepEqual([byId.unknown.emotion, byId.unknown.emotions], ['Wistful', ['Wistful']], 'HR-MOODS-45 an unknown legacy mood shows itself, not Curious or Peaceful');
    assert.deepEqual(byId['unknown-modern'].emotions, ['Wistful'], 'HR-MOODS-45 unreadable moods fall back to the stored mood value');
    assert.deepEqual([byId.missing.emotion, byId.missing.emotions], ['Unknown', ['Unknown']], 'HR-MOODS-46 a missing mood shows Unknown');
    assert.deepEqual(byId.empty.emotions, ['Unknown'], 'HR-MOODS-46 an empty mood shows Unknown');
    assert.equal(JSON.stringify(dreams), before, 'HR-MOODS-45/46 the stored records are not repaired or rewritten');
  });
});
