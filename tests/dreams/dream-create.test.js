// Phase 3.0.4.6: validating and creating a new dream (src/utils/dreamCreate.ts newDreamError,
// createDreamRecord, findByDraftId).
// Migrates HR-DRAFT-30…37 and HR-DEDIT-10 (docs/historical-regression/check-mapping.tsv); every
// assertion message starts with its HR identifier. HR-DEDIT-10 replaces the archived script's
// copy of an older date rule with the real createDreamRecord.
// Math.random is mocked with t.mock (restored automatically) after the fixtures are built, so the
// one rarity roll per new dream is deterministic and countable. Rarity odds belong to 3.0.4.7.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { CARDS, deepFreeze, makeDream } = require('../fixtures/dreams');
const { DreamValidationError, createDreamRecord, findByDraftId, newDreamError } = require('@/utils/dreamCreate');
const { EMPTY_MOODS_ERROR } = require('@/utils/moodSelection');
const { blankFields } = require('@/utils/dreamDraft');

/** Explicit clock: 18 Nov 2026, 09:00 local. */
const NOW = new Date(2026, 10, 18, 9);
const TODAY = '2026-11-18';
const existing = () => deepFreeze([
  makeDream({ id: '1700000000000', createdAt: '2023-11-14T22:13:20.000Z', dreamDate: '2023-11-14', card: CARDS.epic, draftId: 'draft-old' }),
  makeDream({ id: 'legacy-no-draft', createdAt: '2023-10-01T07:00:00.000Z', card: CARDS.common }),
]);
const valid = (over = {}) => ({ text: '  A heron in the hallway  ', moods: ['loved', 'eerie'], title: ' Heron ', dreamDate: '2026-11-12', draftId: 'draft-1', ...over });
/** Math.random mocked to a fixed value; returns the mock so calls can be counted. */
const mockRandom = (t) => t.mock.method(Math, 'random', () => 0.5);

describe('Validating a new dream (newDreamError)', () => {
  test('DC1 at least three trimmed characters of text are required (HR-DRAFT-30)', () => {
    for (const text of ['', 'ab', '  ab  ', '\n\t a ']) assert.notEqual(newDreamError({ text, moods: ['sad'] }, NOW), null, `HR-DRAFT-30 ${JSON.stringify(text)} is too short`);
    for (const text of ['abc', '  abc  ']) assert.equal(newDreamError({ text, moods: ['sad'] }, NOW), null, `HR-DRAFT-30 ${JSON.stringify(text)} is enough`);
    assert.notEqual(newDreamError({ text: undefined, moods: ['sad'] }, NOW), null, 'HR-DRAFT-30 missing text is refused');
    assert.equal(newDreamError({ text: 'abc', moods: [] }, NOW), EMPTY_MOODS_ERROR, 'HR-DRAFT-30 at least one feeling, reported with EMPTY_MOODS_ERROR');
  });
  test('DC2 one to three supported, unique feelings; anything else is refused (HR-DRAFT-31)', () => {
    for (const moods of [['sad'], ['sad', 'loved'], ['sad', 'loved', 'guilty']]) {
      assert.equal(newDreamError({ text: 'abc', moods }, NOW), null, `HR-DRAFT-31 [${moods}] is accepted`);
    }
    for (const moods of [['sad', 'loved', 'guilty', 'eerie'], ['sad', 'sad'], ['happy'], 'sad']) {
      assert.notEqual(newDreamError({ text: 'abc', moods }, NOW), null, `HR-DRAFT-31 ${JSON.stringify(moods)} is refused`);
    }
  });
  test('DC3 the dream date may be omitted, today or earlier; future and invalid dates are refused (HR-DRAFT-32)', () => {
    for (const dreamDate of [undefined, TODAY, '2026-11-17', '2024-02-29']) {
      assert.equal(newDreamError({ text: 'abc', moods: ['sad'], dreamDate }, NOW), null, `HR-DRAFT-32 dreamDate ${dreamDate} is accepted`);
    }
    for (const dreamDate of ['2026-11-19', '9999-12-31', 'nope', '2026-02-30', '']) {
      assert.notEqual(newDreamError({ text: 'abc', moods: ['sad'], dreamDate }, NOW), null, `HR-DRAFT-32 dreamDate ${JSON.stringify(dreamDate)} is refused`);
    }
  });
});

describe('Creating a new dream (createDreamRecord)', () => {
  test('DC4 the creation date rule: omitted means the local date of now; today or past kept; future or invalid throw (HR-DEDIT-10)', (t) => {
    const list = existing();
    mockRandom(t);
    const omitted = createDreamRecord(list, valid({ dreamDate: undefined }), NOW);
    assert.equal(omitted.dream.dreamDate, TODAY, 'HR-DEDIT-10 an omitted dreamDate defaults to the local date of now');
    assert.equal(blankFields('quick', NOW).dreamDate, '2026-11-17', 'HR-DEDIT-10 (unlike the Record form, which defaults to yesterday)');
    assert.equal(createDreamRecord(list, valid({ dreamDate: TODAY }), NOW).dream.dreamDate, TODAY, 'HR-DEDIT-10 today is kept');
    assert.equal(createDreamRecord(list, valid({ dreamDate: '2026-11-16' }), NOW).dream.dreamDate, '2026-11-16', 'HR-DEDIT-10 a past date is kept');
    for (const dreamDate of ['2026-11-19', 'bad', '2026-02-30']) {
      assert.throws(() => createDreamRecord(list, valid({ dreamDate }), NOW), DreamValidationError, `HR-DEDIT-10 ${dreamDate} throws instead of falling back`);
    }
  });
  test('DC5 a valid new dream is added once, first, with its draftId; existing records are untouched; rarity is rolled once (HR-DRAFT-33)', (t) => {
    const list = existing();
    const random = mockRandom(t);
    const { next, dream, created } = createDreamRecord(list, valid(), NOW);
    assert.equal(created, true, 'HR-DRAFT-33 created');
    assert.equal(next.length, 3, 'HR-DRAFT-33 exactly one record added');
    assert.equal(next[0], dream, 'HR-DRAFT-33 the new dream comes first');
    assert.equal(next[1], list[0], 'HR-DRAFT-33 existing records are the same objects');
    assert.equal(next[2], list[1], 'HR-DRAFT-33 in their original order');
    assert.deepEqual(
      { id: dream.id, text: dream.text, title: dream.title, mood: dream.mood, moods: dream.moods, dreamDate: dream.dreamDate, createdAt: dream.createdAt, draftId: dream.draftId },
      { id: `${NOW.getTime()}`, text: 'A heron in the hallway', title: 'Heron', mood: 'loved', moods: ['loved', 'eerie'], dreamDate: '2026-11-12', createdAt: NOW.toISOString(), draftId: 'draft-1' },
      'HR-DRAFT-33 id from now, trimmed text and title, primary and ordered moods, date and draftId');
    assert.equal(random.mock.callCount(), 1, 'HR-DRAFT-33 the rarity is rolled exactly once, through the mocked Math.random');
  });
  test('DC6 a retry with an already committed draftId returns that dream: no duplicate, no re-roll (HR-DRAFT-34)', (t) => {
    const committed = existing(); // explicit fixture: draft-old was committed earlier (fixtures built before the mock)
    const before = JSON.stringify(committed);
    const random = mockRandom(t);
    const retry = createDreamRecord(committed, valid({ draftId: 'draft-old', text: 'A different text later', moods: ['sad'] }), NOW);
    assert.equal(retry.created, false, 'HR-DRAFT-34 created is false');
    assert.equal(retry.dream, committed[0], 'HR-DRAFT-34 the committed dream itself is returned');
    assert.equal(retry.next, committed, 'HR-DRAFT-34 the list is returned unchanged');
    assert.equal(JSON.stringify(committed), before, 'HR-DRAFT-34 no duplicate is added and the committed card is unchanged');
    assert.equal(random.mock.callCount(), 0, 'HR-DRAFT-34 no rarity roll on the retry');
    Math.random();
    assert.equal(random.mock.callCount(), 1, 'HR-DRAFT-34 the mock does intercept Math.random (sanity check)');
  });
  test('DC7 findByDraftId finds the committed dream and nothing else (HR-DRAFT-35)', () => {
    const list = existing();
    assert.equal(findByDraftId(list, 'draft-old'), list[0], 'HR-DRAFT-35 the matching record');
    assert.equal(findByDraftId(list, 'draft-unknown'), undefined, 'HR-DRAFT-35 an unknown draftId matches nothing');
    assert.equal(findByDraftId(list, undefined), undefined, 'HR-DRAFT-35 no draftId never matches a record without one');
    assert.equal(findByDraftId(list, ''), undefined, 'HR-DRAFT-35 an empty draftId never matches');
  });
  test('DC8 invalid input throws DreamValidationError before anything is built (HR-DRAFT-36)', (t) => {
    const list = existing();
    const before = JSON.stringify(list);
    const random = mockRandom(t);
    assert.throws(() => createDreamRecord(list, valid({ moods: [] }), NOW),
      (e) => e instanceof DreamValidationError && e.message === EMPTY_MOODS_ERROR, 'HR-DRAFT-36 no feelings: DreamValidationError with EMPTY_MOODS_ERROR');
    for (const bad of [valid({ text: 'ab' }), valid({ moods: ['sad', 'sad'] }), valid({ dreamDate: '2026-11-19' })]) {
      assert.throws(() => createDreamRecord(list, bad, NOW), DreamValidationError, `HR-DRAFT-36 ${JSON.stringify(bad)} throws DreamValidationError`);
    }
    assert.equal(random.mock.callCount(), 0, 'HR-DRAFT-36 no rarity roll for a refused dream');
    assert.equal(JSON.stringify(list), before, 'HR-DRAFT-36 the existing list is unchanged');
  });
  test('DC9 a new dream never reuses an existing id, even after several collisions (HR-DRAFT-37)', (t) => {
    const stamp = NOW.getTime();
    const clash = (n) => deepFreeze(Array.from({ length: n }, (_, i) => makeDream({ id: `${stamp + i}`, createdAt: '2026-11-01T07:00:00.000Z' })));
    mockRandom(t);
    assert.equal(createDreamRecord(clash(1), valid(), NOW).dream.id, `${stamp + 1}`, 'HR-DRAFT-37 one collision: the next free id');
    const many = clash(3);
    const { next, dream } = createDreamRecord(many, valid(), NOW);
    assert.equal(dream.id, `${stamp + 3}`, 'HR-DRAFT-37 three consecutive collisions: the first free id after them');
    assert.equal(new Set(next.map((d) => d.id)).size, next.length, 'HR-DRAFT-37 all ids unique');
  });
});
