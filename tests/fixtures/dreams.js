/**
 * Minimal, fictional dream records for the dream-domain suites (tests/dreams/).
 *
 * - Every record has an explicit id, `createdAt` and card (title, rarity, element, symbols,
 *   Reflection). Nothing is generated with real randomness, and nothing calls `generateCard`.
 * - Records are deep-frozen, so a function that mutates its input throws in the test.
 * - Shapes follow `src/data/types.ts`: modern records carry `moods` and `dreamDate`; legacy
 *   records (created before those fields existed) have only `mood` and `createdAt`.
 * - No application modules are loaded here.
 *
 * `localISO()` turns a local wall-clock time into the ISO timestamp the app would store. The
 * resulting string depends on the process time zone, by design: tests that use it assert local
 * calendar days, which are the same in every zone.
 */

/** Recursively freezes an object graph and returns it. */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** ISO timestamp of a local wall-clock time (month is 1–12). */
const localISO = (year, month, day, hour = 0, minute = 0) => new Date(year, month - 1, day, hour, minute).toISOString();

/** One explicit card per rarity (fictional content in the shape `generateCard` produces). */
const CARDS = deepFreeze({
  common: {
    title: 'The Door Reverie', rarity: 'common', element: 'Earth', glyph: '', symbols: ['Door'],
    interpretation: 'This dream speaks of a new opportunity or threshold.',
  },
  rare: {
    title: 'The Water Whisper', rarity: 'rare', element: 'Water', glyph: '', symbols: ['Water'],
    interpretation: 'This dream speaks of deep emotions moving beneath the surface.',
  },
  epic: {
    title: 'The Forest Reverie', rarity: 'epic', element: 'Earth', glyph: '', symbols: ['Forest'],
    interpretation: 'This dream speaks of the unknown parts of yourself, waiting to be explored.',
  },
  legendary: {
    title: 'The Flight Reverie', rarity: 'legendary', element: 'Air', glyph: '', symbols: ['Flight'],
    interpretation: 'This dream speaks of a longing for freedom and perspective.',
  },
});

/**
 * A frozen modern record. `id` and `createdAt` are required; everything else has an explicit
 * default and can be overridden (pass `dreamDate: undefined` to omit it).
 */
function makeDream({ id, createdAt, ...rest }) {
  if (typeof id !== 'string' || !id) throw new Error('makeDream: an explicit id is required');
  if (typeof createdAt !== 'string') throw new Error('makeDream: an explicit createdAt is required');
  const record = {
    id,
    text: 'A heron walked slowly through a moonlit hallway.',
    mood: 'peaceful',
    moods: ['peaceful'],
    createdAt,
    card: CARDS.common,
    ...rest,
  };
  for (const [k, v] of Object.entries(record)) if (v === undefined) delete record[k];
  return deepFreeze(record);
}

/** A frozen legacy record: only `mood` and `createdAt` (no `moods`, `dreamDate`, `title` or details). */
function makeLegacyDream({ id, createdAt, mood = 'curious', text = 'An old door stood in a field of ivy.', card = CARDS.common }) {
  if (typeof id !== 'string' || !id) throw new Error('makeLegacyDream: an explicit id is required');
  if (typeof createdAt !== 'string') throw new Error('makeLegacyDream: an explicit createdAt is required');
  return deepFreeze({ id, text, mood, createdAt, card });
}

module.exports = { CARDS, deepFreeze, localISO, makeDream, makeLegacyDream };
