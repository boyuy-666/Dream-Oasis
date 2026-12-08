// Phase 3.0.4.5: deleting a dream (src/utils/dreamDelete.ts removeDream) and how the remaining
// dreams are presented (src/utils/dreamView.ts toDreamViews).
// Migrates HR-DEL-01…09 (docs/historical-regression/check-mapping.tsv); every assertion message
// starts with its HR identifier. HR-DEL-10 (loading a stored "[]" versus a missing key) stays
// deferred to Phase 3.1/3.2: it needs the real loader, not a copy of it.
// These tests cover the pure deletion result only, not persistence or restart behaviour.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { CARDS, deepFreeze, makeDream, makeLegacyDream } = require('../fixtures/dreams');
const { removeDream } = require('@/utils/dreamDelete');
const { toDreamViews } = require('@/utils/dreamView');

/**
 * Five fictional dreams in recording order with known rarities (2 common, 1 rare, 1 epic,
 * 1 legendary), a legacy record, a stored motif, details and dream dates.
 */
const collection = () => deepFreeze([
  makeDream({ id: 'd1', createdAt: '2026-11-01T07:00:00.000Z', dreamDate: '2026-10-31', text: 'A door hummed in a field.', card: CARDS.common }),
  makeLegacyDream({ id: 'd2', createdAt: '2026-11-02T07:00:00.000Z', mood: 'eerie', text: 'The staircase reached calm water.', card: CARDS.rare }),
  makeDream({
    id: 'd3', createdAt: '2026-11-03T07:00:00.000Z', dreamDate: '2026-11-03', text: 'Lanterns hung from ferns.', title: 'Fern Lanterns',
    mood: 'curious', moods: ['curious', 'loved'], motif: 'lake', card: CARDS.epic,
    details: { people: ['Ann'], place: 'Lake', tags: ['Light'], vividness: 5, lucid: false },
  }),
  makeDream({ id: 'd4', createdAt: '2026-11-04T07:00:00.000Z', dreamDate: '2026-11-04', text: 'Moths circled a pink flower.', mood: 'joyful', moods: ['joyful'], card: CARDS.legendary }),
  makeDream({ id: 'd5', createdAt: '2026-11-05T07:00:00.000Z', dreamDate: '2026-11-05', text: 'An old clock rang twice.', card: CARDS.common }),
]);
const ids = (list) => list.map((d) => d.id);
const byId = (list) => Object.fromEntries(list.map((d) => [d.id, d]));
/** What a card shows, without the card number (that follows recording order and may change). */
const shown = (v) => ({ rarity: v.rarity, motif: v.motif, element: v.element, title: v.title, text: v.text, emotions: v.emotions, dreamDate: v.dreamDate, details: v.details });

describe('Removing a dream', () => {
  test('DL1 exactly the requested dream is removed and the others keep their order, wherever it was (HR-DEL-01)', () => {
    const expected = { d1: ['d2', 'd3', 'd4', 'd5'], d3: ['d1', 'd2', 'd4', 'd5'], d5: ['d1', 'd2', 'd3', 'd4'] };
    for (const [id, survivors] of Object.entries(expected)) {
      const after = removeDream(collection(), id);
      assert.deepEqual(ids(after), survivors, `HR-DEL-01 deleting ${id} leaves ${survivors.join(', ')} in order`);
    }
  });
  test('DL2 a new array is returned; the input list is not changed (HR-DEL-02)', () => {
    const list = collection(); // frozen: removing in place would throw
    const before = JSON.stringify(list);
    const after = removeDream(list, 'd3');
    assert.notEqual(after, list, 'HR-DEL-02 a new array');
    assert.equal(JSON.stringify(list), before, 'HR-DEL-02 the input list is unchanged');
    assert.deepEqual(ids(list), ['d1', 'd2', 'd3', 'd4', 'd5'], 'HR-DEL-02 the input still holds all five dreams');
  });
  test('DL3 every remaining record is the same object, with every field unchanged (HR-DEL-03)', () => {
    const list = collection();
    const snapshots = Object.fromEntries(list.map((d) => [d.id, JSON.stringify(d)]));
    const before = byId(list);
    for (const deleted of ['d1', 'd3', 'd5']) {
      const after = removeDream(list, deleted);
      for (const d of after) {
        assert.equal(d, before[d.id], `HR-DEL-03 ${d.id} is the identical object after deleting ${deleted}`);
        assert.equal(JSON.stringify(d), snapshots[d.id], `HR-DEL-03 ${d.id} keeps id, createdAt, dreamDate, text, title, moods, details, motif and card`);
      }
    }
  });
  test('DL4 the remaining cards still show the same rarity, artwork, text, title, emotions and date (HR-DEL-04)', () => {
    const list = collection();
    const viewsBefore = byId(toDreamViews(list));
    for (const deleted of ['d1', 'd3', 'd5']) {
      const viewsAfter = toDreamViews(removeDream(list, deleted));
      assert.equal(viewsAfter.length, 4, `HR-DEL-04 four cards remain after deleting ${deleted}`);
      for (const v of viewsAfter) {
        assert.deepEqual(shown(v), shown(viewsBefore[v.id]), `HR-DEL-04 card ${v.id} is shown as before after deleting ${deleted}`);
      }
    }
    // The card number is derived from recording order and is deliberately not asserted here.
  });
  test("DL5 the deleted card's rarity count drops by one; the other counts stay (HR-DEL-05)", () => {
    const counts = (list) => {
      const c = { common: 0, rare: 0, epic: 0, legendary: 0 };
      for (const d of list) c[d.card.rarity] += 1;
      return c;
    };
    assert.deepEqual(counts(collection()), { common: 2, rare: 1, epic: 1, legendary: 1 }, 'HR-DEL-05 precondition: known rarities');
    const expected = {
      d1: { common: 1, rare: 1, epic: 1, legendary: 1 },
      d2: { common: 2, rare: 0, epic: 1, legendary: 1 },
      d3: { common: 2, rare: 1, epic: 0, legendary: 1 },
      d4: { common: 2, rare: 1, epic: 1, legendary: 0 },
    };
    for (const [id, after] of Object.entries(expected)) {
      const list = removeDream(collection(), id);
      assert.equal(list.length, 4, `HR-DEL-05 deleting ${id} leaves four dreams`);
      assert.deepEqual(counts(list), after, `HR-DEL-05 deleting ${id} changes only its own rarity count`);
    }
  });
});

describe('Invalid and repeated deletion', () => {
  test('DL6 an unknown or empty id, or an empty collection, throws and changes nothing (HR-DEL-06)', () => {
    const list = collection();
    const before = JSON.stringify(list);
    for (const id of ['nope', 'D1', ' d1', '']) {
      assert.throws(() => removeDream(list, id), Error, `HR-DEL-06 id ${JSON.stringify(id)} throws instead of silently succeeding`);
    }
    assert.throws(() => removeDream(deepFreeze([]), 'd1'), Error, 'HR-DEL-06 deleting from an empty collection throws');
    assert.equal(JSON.stringify(list), before, 'HR-DEL-06 failed attempts leave the collection and its records unchanged');
    // Even a malformed record stored with an empty id is never removed by an empty-id request.
    const malformed = deepFreeze([...list, { ...makeDream({ id: 'blank', createdAt: '2026-11-08T07:00:00.000Z' }), id: '' }]);
    assert.throws(() => removeDream(malformed, ''), Error, 'HR-DEL-06 an empty id throws even when a record has an empty id');
  });
  test('DL7 deleting an already deleted id throws and removes nothing more (HR-DEL-07)', () => {
    const after = deepFreeze(removeDream(collection(), 'd3'));
    const before = JSON.stringify(after);
    assert.throws(() => removeDream(after, 'd3'), Error, 'HR-DEL-07 the second delete of d3 throws');
    assert.equal(JSON.stringify(after), before, 'HR-DEL-07 the remaining four dreams are unchanged');
    assert.deepEqual(ids(after), ['d1', 'd2', 'd4', 'd5'], 'HR-DEL-07 nothing else was removed');
  });
});

describe('Malformed and final collections', () => {
  test('DL8 with a duplicated id (malformed data), only one of the two records is removed (HR-DEL-08)', () => {
    // Duplicate ids are not valid stored data; this protects today's defensive behaviour only.
    // Validation and recovery of duplicates belong to Phase 3.1.
    const twinA = makeDream({ id: 'twin', createdAt: '2026-11-06T07:00:00.000Z', text: 'First twin.', card: CARDS.rare });
    const twinB = makeDream({ id: 'twin', createdAt: '2026-11-07T07:00:00.000Z', text: 'Second twin.', card: CARDS.epic });
    const [d1, d2] = collection();
    const list = deepFreeze([d1, twinA, d2, twinB]);
    const after = removeDream(list, 'twin');
    assert.equal(after.length, 3, 'HR-DEL-08 exactly one record removed');
    const twins = after.filter((d) => d.id === 'twin');
    assert.equal(twins.length, 1, 'HR-DEL-08 one of the two records with that id remains');
    assert.ok(twins[0] === twinA || twins[0] === twinB, 'HR-DEL-08 the remaining twin is one of the original objects, unchanged');
    assert.deepEqual(after.filter((d) => d.id !== 'twin'), [d1, d2], 'HR-DEL-08 unrelated records are kept, same objects, in order');
  });
  test('DL9 deleting the only remaining dream returns an empty list (HR-DEL-09)', () => {
    const only = deepFreeze([collection()[2]]);
    const before = JSON.stringify(only);
    const after = removeDream(only, 'd3');
    assert.deepEqual(after, [], 'HR-DEL-09 an empty array');
    assert.equal(JSON.stringify(after), '[]', 'HR-DEL-09 which serialises as "[]"');
    assert.equal(JSON.stringify(only), before, 'HR-DEL-09 the one-record input is unchanged');
  });
});
