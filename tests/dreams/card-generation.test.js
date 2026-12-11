// Phase 3.0.4.7: new Dream Card generation and the rarity roll (src/utils/generateCard.ts
// RARITY_ODDS, rollRarity, generateCard).
// Migrates HR-RAR-01…18, HR-EDIT-21 and HR-MOODS-43/44 (docs/historical-regression/check-mapping.tsv);
// every assertion message starts with its HR identifier. HR-RAR-19 (stored rarity is never
// re-rolled) stays covered by i18n PR1, PR4 and LZ3.
// No uncontrolled randomness: rollRarity gets an injected random source, and generateCard's single
// roll goes through t.mock.method(Math, 'random') (restored automatically after each test).
// These tests protect the current approved rarity system (50/32/14/4). A future, separately
// approved Dream Classification System would change production code and these tests together.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { RARITY_ODDS, rollRarity, generateCard } = require('@/utils/generateCard');

const FLYING = 'I was flying over a silver ocean under two moons.';
/** One random value inside each rarity band: common, rare, epic, legendary. */
const ONE_OF_EACH = [0.1, 0.6, 0.9, 0.99];
const withoutRarity = ({ rarity, ...rest }) => rest;
/** Math.random mocked to return `values` in order (one per call); returns the mock. */
const mockRandomSequence = (t, values) => {
  const queue = [...values];
  return t.mock.method(Math, 'random', () => {
    if (!queue.length) throw new Error('Math.random called more often than expected');
    return queue.shift();
  });
};

describe('Rarity table and roll', () => {
  test('CG1 the approved odds: common 50, rare 32, epic 14, legendary 4, summing to 100 (HR-RAR-01, 02, HR-EDIT-21, HR-MOODS-44)', () => {
    assert.deepEqual(RARITY_ODDS.map((o) => [o.rarity, o.percent]), [['common', 50], ['rare', 32], ['epic', 14], ['legendary', 4]],
      'HR-RAR-02 / HR-EDIT-21 / HR-MOODS-44 the exact table, in order');
    assert.equal(RARITY_ODDS.reduce((sum, o) => sum + o.percent, 0), 100, 'HR-RAR-01 the odds sum to exactly 100');
    assert.deepEqual([...new Set(RARITY_ODDS.map((o) => o.rarity))].sort(), ['common', 'epic', 'legendary', 'rare'], 'HR-RAR-02 each rarity exactly once');
    assert.equal(RARITY_ODDS.length, 4, 'HR-RAR-02 no other rarity');
  });
  test('CG2 every boundary maps to the right rarity, with exactly one call to the random source (HR-RAR-03…11)', () => {
    const cases = [
      ['HR-RAR-03', 0, 'common'], ['HR-RAR-04', 0.4999999, 'common'], ['HR-RAR-05', 0.5, 'rare'], ['HR-RAR-06', 0.8199999, 'rare'],
      ['HR-RAR-07', 0.82, 'epic'], ['HR-RAR-08', 0.9599999, 'epic'], ['HR-RAR-09', 0.96, 'legendary'], ['HR-RAR-10', 0.9999999999, 'legendary'],
      ['HR-RAR-11', 1, 'legendary'], // defensive floating-point guard, not an ordinary Math.random output
    ];
    for (const [id, value, expected] of cases) {
      let calls = 0;
      const rarity = rollRarity(() => { calls += 1; return value; });
      assert.equal(rarity, expected, `${id} random() = ${value} gives ${expected}`);
      assert.equal(calls, 1, `${id} the random source is called exactly once`);
    }
  });
  test('CG3 10,000 evenly spaced inputs land exactly 5,000 / 3,200 / 1,400 / 400 (HR-RAR-12…15)', () => {
    // Verifies the interval mapping of the algorithm, not the statistical quality of Math.random.
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (let k = 0; k < 10000; k++) counts[rollRarity(() => k / 10000)] += 1;
    assert.equal(counts.common, 5000, 'HR-RAR-12 common: 5,000 of 10,000 (50%)');
    assert.equal(counts.rare, 3200, 'HR-RAR-13 rare: 3,200 of 10,000 (32%)');
    assert.equal(counts.epic, 1400, 'HR-RAR-14 epic: 1,400 of 10,000 (14%)');
    assert.equal(counts.legendary, 400, 'HR-RAR-15 legendary: 400 of 10,000 (4%)');
    assert.equal(counts.common + counts.rare + counts.epic + counts.legendary, 10000, 'HR-RAR-12…15 every input lands in a rarity');
  });
});

describe('New cards', () => {
  test('CG4 each new card rolls its own rarity, independent of text and mood, exactly once (HR-RAR-16)', (t) => {
    const random = mockRandomSequence(t, ONE_OF_EACH);
    const rarities = ONE_OF_EACH.map(() => generateCard(FLYING, 'peaceful').rarity);
    assert.deepEqual(rarities, ['common', 'rare', 'epic', 'legendary'], 'HR-RAR-16 identical text and mood receive each forced rarity');
    assert.equal(random.mock.callCount(), 4, 'HR-RAR-16 exactly one roll per new card');
  });
  test('CG5 different texts and moods receive the same forced rarity (HR-RAR-16)', (t) => {
    const inputs = [[FLYING, 'peaceful'], ['A door creaked in the dark.', 'eerie'], ['Hi.', 'guilty']];
    const random = mockRandomSequence(t, inputs.map(() => 0.97));
    for (const [text, mood] of inputs) assert.equal(generateCard(text, mood).rarity, 'legendary', `HR-RAR-16 "${text}" / ${mood} is legendary when the roll is`);
    assert.equal(random.mock.callCount(), inputs.length, 'HR-RAR-16 one roll per card');
  });
  test('CG6 only the rarity varies: title, element, glyph, symbols and Reflection are the same for the same input (HR-RAR-17, HR-MOODS-43)', (t) => {
    const inputs = [[FLYING, 'peaceful'], ['Wolves sang under a broken bridge.', 'sad'], ['I fell through the water by an old house.', 'helpless']];
    mockRandomSequence(t, inputs.flatMap(() => ONE_OF_EACH));
    for (const [text, mood] of inputs) {
      const id = mood === 'peaceful' ? 'HR-RAR-17' : 'HR-MOODS-43';
      const cards = ONE_OF_EACH.map(() => generateCard(text, mood));
      assert.deepEqual(cards.map((c) => c.rarity), ['common', 'rare', 'epic', 'legendary'], `${id} precondition: four different rarities for "${text}"`);
      for (const card of cards.slice(1)) {
        assert.deepEqual(withoutRarity(card), withoutRarity(cards[0]), `${id} "${text}" / ${mood}: every other field is identical`);
      }
      // The current card shape; a future authorized schema change updates this with the production code.
      assert.deepEqual(Object.keys(cards[0]).sort(), ['element', 'glyph', 'interpretation', 'rarity', 'symbols', 'title'], `${id} the current card has exactly these six fields`);
    }
  });
  test('CG7 existing title, element and symbol rules (HR-RAR-18)', (t) => {
    mockRandomSequence(t, Array(6).fill(0.3));
    const flying = generateCard(FLYING, 'peaceful');
    assert.deepEqual([flying.title, flying.element, flying.glyph, flying.symbols], ['The Flight Reverie', 'Air', '🕊️', ['Flight', 'Ocean']],
      'HR-RAR-18 "flying" leads: The Flight Reverie, Air; recognised symbols in text order');
    assert.equal(generateCard('A door creaked in the dark.', 'eerie').title, 'The Door Whisper', 'HR-RAR-18 eerie dreams are a Whisper');
    assert.equal(generateCard('A door creaked in the dark.', 'anxious').title, 'The Door Whisper', 'HR-RAR-18 anxious dreams are a Whisper');
    assert.deepEqual(generateCard('Fly, flying and water, then fly again over the ocean, the moon and a door.', 'joyful').symbols, ['Flight', 'Water', 'Ocean'],
      'HR-RAR-18 symbols deduplicated, in text order, at most three');
    const plain = generateCard('Walking through a long corridor at night', 'curious');
    assert.deepEqual([plain.symbols, plain.element], [['Mystery'], 'Spirit'], 'HR-RAR-18 no recognised symbol: Mystery, Spirit');
    assert.equal(generateCard('Hi.', 'curious').title, 'Unnamed Dream', 'HR-RAR-18 too little text for a title: Unnamed Dream');
  });
});
