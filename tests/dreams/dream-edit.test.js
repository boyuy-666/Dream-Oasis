// Phase 3.0.4.4: editing a saved dream (src/utils/dreamEdit.ts applyDreamEdit) and how an edited
// dream is presented (src/utils/dreamView.ts motifFor / toDreamViews).
// Migrates HR-DEDIT-01…09, HR-EDIT-01…06, 08…20 and 23, and HR-MOODS-32…40 and 47
// (docs/historical-regression/check-mapping.tsv); every assertion message starts with its HR
// identifier. Not here: HR-EDIT-07 (real list replacement, Phase 3.1), HR-EDIT-21 (odds, 3.0.4.7),
// HR-EDIT-22 (already covered) and HR-DEDIT-10 (new-dream dates, 3.0.4.6).
// Records are deep-frozen fixtures with explicit cards; nothing here rolls real randomness.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { CARDS, deepFreeze, localISO, makeDream, makeLegacyDream } = require('../fixtures/dreams');
const { applyDreamEdit } = require('@/utils/dreamEdit');
const { motifFor, toDreamViews } = require('@/utils/dreamView');
const { todayKey } = require('@/utils/dreamDates');
const { EMPTY_MOODS_ERROR } = require('@/utils/moodSelection');

const FLYING = 'I was flying over a silver ocean under two moons.';
const CLOCK = '  A huge clock in a clearing, ringed by mushrooms.  ';

/** A legacy record (only `mood`, no title, details, motif or dreamDate) whose art is derived from its text. */
const legacyFlight = () => makeLegacyDream({ id: 'legacy-flight', createdAt: '2026-11-10T07:00:00.000Z', mood: 'peaceful', text: FLYING, card: CARDS.common });
/** A modern record with every optional field, a dream date and an unknown (future) detail key. */
const modernFull = () => makeDream({
  id: 'modern-full', createdAt: '2026-11-11T08:00:00.000Z', text: 'Tiny lanterns hung from fern fronds.', mood: 'curious', moods: ['curious', 'nostalgic'],
  title: 'Lantern Path', dreamDate: '2026-11-10', card: CARDS.rare,
  details: { people: ['My sister'], place: 'Behind my old school', tags: ['Garden', 'Light'], vividness: 4, lucid: false, futureKey: 'keep me' },
});
/** One of every kind of edit, as the Edit Dream screen sends it. */
const EDITS = {
  text: { text: CLOCK },
  title: { text: FLYING, title: '  Ringing Hours  ' },
  mood: { text: FLYING, moods: ['anxious', 'helpless'] },
  details: { text: FLYING, details: { people: ['Ann'], place: ' Lake ', tags: ['Water'], vividness: 2, lucid: true } },
  date: { text: FLYING, dreamDate: '2026-10-20' },
};
const CARD_FIELDS = ['title', 'rarity', 'element', 'symbols', 'glyph', 'interpretation'];
const view = (dreams, id) => toDreamViews(dreams).find((v) => v.id === id);

describe('Identity, card and randomness', () => {
  test('DE1 every kind of edit keeps the id, createdAt and the original card (HR-EDIT-01, 02, HR-DEDIT-03, HR-MOODS-34)', () => {
    for (const prev of [legacyFlight(), modernFull()]) {
      const cardSnapshot = JSON.parse(JSON.stringify(prev.card));
      for (const [kind, edit] of Object.entries(EDITS)) {
        const next = applyDreamEdit(prev, deepFreeze({ ...edit }));
        const id = kind === 'date' ? 'HR-DEDIT-03' : kind === 'mood' ? 'HR-MOODS-34' : 'HR-EDIT-01';
        assert.equal(next.id, prev.id, `${id} ${prev.id} ${kind} edit keeps the id`);
        assert.equal(next.createdAt, prev.createdAt, `${id} ${prev.id} ${kind} edit keeps createdAt`);
        assert.equal(next.card, prev.card, `HR-EDIT-02 ${prev.id} ${kind} edit keeps the same card object`);
        assert.deepEqual(next.card, cardSnapshot, `HR-EDIT-02 ${prev.id} ${kind} edit leaves the card content unchanged`);
        for (const f of CARD_FIELDS) assert.deepEqual(next.card[f], cardSnapshot[f], `HR-EDIT-02 ${prev.id} ${kind} edit keeps card.${f}`);
      }
    }
  });
  test('DE2 editing never calls Math.random, so rarity is never re-rolled (HR-EDIT-20)', (t) => {
    const records = [legacyFlight(), modernFull()]; // built before the mock is installed
    const random = t.mock.method(Math, 'random'); // restored automatically after this test
    for (let i = 0; i < 20; i++) {
      for (const prev of records) for (const edit of Object.values(EDITS)) applyDreamEdit(prev, edit);
    }
    assert.equal(random.mock.callCount(), 0, 'HR-EDIT-20 200 edits made zero Math.random() calls');
    Math.random();
    assert.equal(random.mock.callCount(), 1, 'HR-EDIT-20 the mock does intercept Math.random (sanity check)');
  });
  test('DE3 an edit never mutates the stored record, its card, details or moods, nor the edit itself (HR-EDIT-23)', () => {
    for (const prev of [legacyFlight(), modernFull()]) {
      const before = JSON.stringify(prev);
      for (const [kind, raw] of Object.entries(EDITS)) {
        const edit = deepFreeze(JSON.parse(JSON.stringify(raw)));
        const editBefore = JSON.stringify(edit);
        const next = applyDreamEdit(prev, edit); // a write to a frozen input would throw
        assert.equal(JSON.stringify(prev), before, `HR-EDIT-23 ${prev.id} unchanged after a ${kind} edit`);
        assert.equal(JSON.stringify(edit), editBefore, `HR-EDIT-23 the ${kind} edit input is unchanged`);
        assert.notEqual(next, prev, `HR-EDIT-23 a ${kind} edit returns a new record`);
      }
    }
  });
});

describe('Text, title and details', () => {
  test('DE4 text is trimmed; a custom title is trimmed, stored and shown (HR-EDIT-03, 05, 11)', () => {
    const prev = legacyFlight();
    const next = applyDreamEdit(prev, { text: CLOCK, title: '  Ringing Hours  ' });
    assert.equal(next.text, 'A huge clock in a clearing, ringed by mushrooms.', 'HR-EDIT-03 the dream text is stored trimmed');
    assert.equal(next.title, 'Ringing Hours', 'HR-EDIT-05 the custom title is stored trimmed');
    assert.equal(view([next], prev.id).title, 'Ringing Hours', 'HR-EDIT-11 the view shows the edited title');
  });
  test('DE5 a null or blank title removes the custom title and the card title shows; an omitted title is kept (HR-EDIT-14)', () => {
    const prev = modernFull();
    for (const title of [null, '', '   ']) {
      const next = applyDreamEdit(prev, { text: prev.text, title });
      assert.ok(!('title' in next), `HR-EDIT-14 title ${JSON.stringify(title)} removes the custom title`);
      assert.equal(view([next], prev.id).title, CARDS.rare.title, `HR-EDIT-14 title ${JSON.stringify(title)} falls back to the card title`);
    }
    assert.equal(applyDreamEdit(prev, { text: prev.text }).title, 'Lantern Path', 'HR-EDIT-14 an edit without a title keeps the custom title');
  });
  test('DE6 supplied details are stored, strings trimmed, meaningful falsy values kept (HR-EDIT-06)', () => {
    const next = applyDreamEdit(legacyFlight(), { text: FLYING, details: { people: ['My sister'], place: ' The old school ', tags: ['Water', 'Bells'], vividness: 4, lucid: true } });
    assert.deepEqual(next.details, { people: ['My sister'], place: 'The old school', tags: ['Water', 'Bells'], vividness: 4, lucid: true },
      'HR-EDIT-06 people, place (trimmed), tags, vividness and lucid stored');
    const notLucid = applyDreamEdit(legacyFlight(), { text: FLYING, details: { place: 'Lake', lucid: false } });
    assert.deepEqual(notLucid.details, { place: 'Lake', lucid: false }, 'HR-EDIT-06 lucid: false is kept, not dropped as empty');
  });
  test('DE7 an edit without a details property leaves the details as they were (HR-EDIT-15)', () => {
    const prev = modernFull();
    const next = applyDreamEdit(prev, { text: 'Glass trees and bells.', moods: ['joyful'], title: null });
    assert.deepEqual(next.details, prev.details, 'HR-EDIT-15 details untouched, including lucid: false and the unknown key');
  });
  test('DE8 supplied details replace the editable fields: cleared or omitted ones are removed, unknown keys kept, no empty object (HR-EDIT-16, 17)', () => {
    const prev = modernFull();
    const cleared = applyDreamEdit(prev, { text: prev.text, details: { people: [], place: '   ', tags: [], vividness: undefined } });
    assert.deepEqual(cleared.details, { futureKey: 'keep me' }, 'HR-EDIT-16 emptied and omitted editable fields removed; the unknown key survives');
    const placeOnly = applyDreamEdit(prev, { text: prev.text, details: { place: 'Harbour' } });
    assert.deepEqual(placeOnly.details, { place: 'Harbour', futureKey: 'keep me' },
      'HR-EDIT-16 a supplied details object is the full editable state: fields it omits are removed');
    const legacyEmpty = applyDreamEdit(legacyFlight(), { text: FLYING, details: {} });
    assert.ok(!('details' in legacyEmpty), 'HR-EDIT-17 a record without details does not gain an empty details object');
    const allCleared = applyDreamEdit(makeDream({ id: 'only-place', createdAt: '2026-11-12T07:00:00.000Z', details: { place: 'Lake' } }),
      { text: 'x', details: { place: ' ' } });
    assert.ok(!('details' in allCleared), 'HR-EDIT-17 the details property is removed when no field remains');
  });
});

describe('Artwork and presentation', () => {
  test('DE9 the first edit freezes the artwork shown before it, which the new text would otherwise change (HR-EDIT-08, 12)', () => {
    const prev = legacyFlight();
    const shownBefore = motifFor(prev);
    assert.equal(shownBefore, 'moths', 'HR-EDIT-08 precondition: the legacy fixture derives the moths motif');
    const next = applyDreamEdit(prev, { text: CLOCK, title: 'Ringing Hours' });
    assert.notEqual(motifFor({ ...next, motif: undefined }), shownBefore,
      'HR-EDIT-12 precondition: without freezing, the edited text and title would derive different art');
    assert.equal(next.motif, shownBefore, 'HR-EDIT-08 the pre-edit motif is stored on the first edit');
    assert.equal(motifFor(next), shownBefore, 'HR-EDIT-08 the edited dream still shows its original artwork');
  });
  test('DE10 text, date and mood edits keep the displayed artwork, rarity, element and card number (HR-EDIT-09, 10, HR-DEDIT-04)', () => {
    const list = deepFreeze([
      makeDream({ id: 'first', createdAt: '2026-11-01T07:00:00.000Z', dreamDate: '2026-11-01', card: CARDS.epic }),
      legacyFlight(), // createdAt 2026-11-10: card Nº 2
      makeDream({ id: 'third', createdAt: '2026-11-20T07:00:00.000Z', dreamDate: '2026-11-20', card: CARDS.legendary }),
    ]);
    const pick = (v) => ({ motif: v.motif, rarity: v.rarity, element: v.element, no: v.no });
    const before = toDreamViews(list).map(pick);
    assert.deepEqual(before.map((v) => v.no), [1, 2, 3], 'HR-EDIT-10 precondition: card numbers follow createdAt');
    const cases = [
      ['HR-EDIT-09', 'text', { text: CLOCK }],
      ['HR-DEDIT-04', 'date (moved before every other dream)', { text: FLYING, dreamDate: '2026-10-01' }],
      ['HR-EDIT-09', 'mood', { text: FLYING, moods: ['scared'] }],
    ];
    for (const [id, kind, edit] of cases) {
      const after = toDreamViews(list.map((d) => (d.id === 'legacy-flight' ? applyDreamEdit(d, edit) : d))).map(pick);
      assert.deepEqual(after, before, `${id} a ${kind} edit keeps motif, rarity, element and card number of every dream (HR-EDIT-10)`);
    }
  });
  test('DE11 a later edit keeps the motif frozen by the first edit (HR-EDIT-13)', () => {
    const first = applyDreamEdit(legacyFlight(), { text: CLOCK });
    const second = applyDreamEdit(deepFreeze(first), { text: 'Glass trees and bells.', moods: ['joyful'], title: 'Bells' });
    assert.equal(second.motif, 'moths', 'HR-EDIT-13 the second edit keeps the originally frozen motif');
    assert.equal(motifFor(second), 'moths', 'HR-EDIT-13 and still shows it');
  });
  test('DE12 viewing never writes a motif; an invalid stored motif is ignored (HR-EDIT-18, 19)', () => {
    const unedited = legacyFlight();
    const shown = toDreamViews([unedited])[0].motif; // a write to the frozen record would throw
    assert.equal(shown, motifFor(unedited), 'HR-EDIT-18 an unedited record shows its derived motif');
    assert.ok(!('motif' in unedited), 'HR-EDIT-18 no motif field is added by viewing');
    assert.equal(motifFor({ ...unedited, motif: 'not-a-motif' }), 'moths', 'HR-EDIT-19 an invalid stored motif falls back to the derived art');
    assert.equal(motifFor({ ...unedited, motif: 'lake' }), 'lake', 'HR-EDIT-19 a valid stored motif is used');
  });
});

describe('Date editing', () => {
  const legacyDoor = () => makeLegacyDream({ id: 'legacy-door', createdAt: localISO(2026, 11, 12, 7), text: 'A door in a field hummed.', card: CARDS.epic });
  test('DE13 a legacy record shows the local calendar date of its createdAt (HR-DEDIT-01)', () => {
    assert.equal(toDreamViews([legacyDoor()])[0].dreamDate, '2026-11-12', 'HR-DEDIT-01 effective date = local day of createdAt');
  });
  test('DE14 an explicit date edit is stored and shown (HR-DEDIT-02)', () => {
    const moved = applyDreamEdit(legacyDoor(), { text: 'A door in a field hummed.', dreamDate: '2026-10-20' });
    assert.equal(moved.dreamDate, '2026-10-20', 'HR-DEDIT-02 dreamDate stored on a legacy record');
    assert.equal(toDreamViews([moved])[0].dreamDate, '2026-10-20', 'HR-DEDIT-02 and shown');
    const changed = applyDreamEdit(modernFull(), { text: 'x', dreamDate: '2026-09-01' });
    assert.equal(changed.dreamDate, '2026-09-01', 'HR-DEDIT-02 an existing dreamDate is replaced');
  });
  test('DE15 non-date edits keep an existing date and never add one to a legacy record (HR-DEDIT-05, 06)', () => {
    for (const [kind, edit] of Object.entries(EDITS).filter(([k]) => k !== 'date')) {
      assert.ok(!('dreamDate' in applyDreamEdit(legacyDoor(), edit)), `HR-DEDIT-05 a ${kind} edit adds no dreamDate to a legacy record`);
      assert.equal(applyDreamEdit(modernFull(), edit).dreamDate, '2026-11-10', `HR-DEDIT-06 a ${kind} edit keeps the existing dreamDate`);
    }
  });
  test('DE16 invalid and future dates are rejected; today, past dates and Feb 29 of a leap year are accepted (HR-DEDIT-07, 08, 09)', () => {
    const prev = legacyDoor();
    for (const bad of ['2026-02-30', '2026-1-5', '2026-13-01', '2023-02-29', 'yesterday', '']) {
      assert.throws(() => applyDreamEdit(prev, { text: 'x', dreamDate: bad }), /Invalid dream date/, `HR-DEDIT-07 ${JSON.stringify(bad)} is rejected`);
    }
    assert.throws(() => applyDreamEdit(prev, { text: 'x', dreamDate: '9999-12-31' }), /cannot be in the future/, 'HR-DEDIT-08 a future date is rejected');
    assert.equal(applyDreamEdit(prev, { text: 'x', dreamDate: '2024-02-29' }).dreamDate, '2024-02-29', 'HR-DEDIT-09 Feb 29, 2024 is accepted');
    assert.equal(applyDreamEdit(prev, { text: 'x', dreamDate: '2001-01-01' }).dreamDate, '2001-01-01', 'HR-DEDIT-08 a past date is accepted');
    // Built from the real clock just before the call; across midnight it is yesterday, still accepted.
    const today = todayKey();
    assert.equal(applyDreamEdit(prev, { text: 'x', dreamDate: today }).dreamDate, today, 'HR-DEDIT-08 today is not a future date');
  });
});

describe('Mood editing', () => {
  test('DE17 a legacy record keeps its single-mood shape when moods are not edited (HR-MOODS-32)', () => {
    for (const [kind, edit] of Object.entries(EDITS).filter(([k]) => k !== 'mood')) {
      const next = applyDreamEdit(legacyFlight(), edit);
      assert.ok(!('moods' in next), `HR-MOODS-32 a ${kind} edit adds no moods array`);
      assert.equal(next.mood, 'peaceful', `HR-MOODS-32 a ${kind} edit keeps the stored mood`);
    }
  });
  test('DE18 a mood edit writes the ordered moods and the primary mood (HR-MOODS-33, HR-EDIT-04)', () => {
    const next = applyDreamEdit(legacyFlight(), { text: FLYING, moods: ['nostalgic', 'curious'] });
    assert.deepEqual(next.moods, ['nostalgic', 'curious'], 'HR-MOODS-33 moods stored in order');
    assert.equal(next.mood, 'nostalgic', 'HR-EDIT-04 the primary mood is updated');
  });
  test('DE19 reordering the moods changes the primary mood (HR-MOODS-35)', () => {
    const next = applyDreamEdit(modernFull(), { text: 'x', moods: ['nostalgic', 'curious'] });
    assert.deepEqual([next.mood, next.moods], ['nostalgic', ['nostalgic', 'curious']], 'HR-MOODS-35 the new first mood is the primary');
  });
  test('DE20 empty, duplicate, over-limit and unsupported mood edits are rejected by the shared validator (HR-MOODS-36, 37, 38)', () => {
    const prev = modernFull();
    assert.throws(() => applyDreamEdit(prev, { text: 'x', moods: [] }), (e) => e.message === EMPTY_MOODS_ERROR, 'HR-MOODS-36 an empty selection');
    assert.throws(() => applyDreamEdit(prev, { text: 'x', moods: ['sad', 'sad'] }), 'HR-MOODS-37 a duplicate');
    assert.throws(() => applyDreamEdit(prev, { text: 'x', moods: ['sad', 'eerie', 'lonely', 'angry'] }), 'HR-MOODS-38 four moods');
    assert.throws(() => applyDreamEdit(prev, { text: 'x', moods: ['sad', 'happy'] }), 'HR-MOODS-38 an unsupported mood');
  });
  test('DE21 the stored moods are a copy of the caller-owned array (HR-MOODS-39)', () => {
    const input = ['sad', 'eerie'];
    const next = applyDreamEdit(legacyFlight(), { text: 'x', moods: input });
    input.push('angry');
    input[0] = 'joyful';
    assert.deepEqual(next.moods, ['sad', 'eerie'], 'HR-MOODS-39 later changes to the caller array do not reach the edited record');
    assert.notEqual(next.moods, input, 'HR-MOODS-39 not the same array');
  });
  test('DE22 the newest moods can be saved through an edit (HR-MOODS-40)', () => {
    const next = applyDreamEdit(legacyFlight(), { text: 'x', moods: ['helpless', 'loved', 'overwhelmed'] });
    assert.deepEqual([next.mood, next.moods], ['helpless', ['helpless', 'loved', 'overwhelmed']], 'HR-MOODS-40 saved with helpless as primary');
    const other = applyDreamEdit(legacyFlight(), { text: 'x', moods: ['embarrassed', 'guilty'] });
    assert.deepEqual(other.moods, ['embarrassed', 'guilty'], 'HR-MOODS-40 embarrassed and guilty saved');
  });
  test('DE23 the view lists edited emotions in order, keeping the card and artwork (HR-MOODS-47)', () => {
    const prev = legacyFlight();
    const before = view([prev], prev.id);
    const next = applyDreamEdit(prev, { text: FLYING, moods: ['nostalgic', 'curious', 'loved'] });
    const after = view([next], prev.id);
    assert.deepEqual([after.emotion, after.emotions], ['Nostalgic', ['Nostalgic', 'Curious', 'Loved']], 'HR-MOODS-47 emotions in edited order');
    assert.deepEqual([after.motif, after.rarity, after.element, after.no], [before.motif, before.rarity, before.element, before.no],
      'HR-MOODS-47 artwork, rarity, element and number unchanged');
  });
});
