// Phase 3.0.4.6: the Record form's draft model (src/utils/dreamDraft.ts): defaults, what counts
// as worth keeping, serialisation and parsing, the recovery preview, committing unconfirmed
// People/Tags and building the input for a new dream.
// Migrates HR-DRAFT-01, 03…05, 07…29 (docs/historical-regression/check-mapping.tsv); every
// assertion message starts with its HR identifier. HR-DRAFT-02 and 06 are covered by
// tests/voice/dictation.test.js D10. Expected values are written out, never computed with the
// functions under test.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { deepFreeze } = require('../fixtures/dreams');
const D = require('@/utils/dreamDraft');

/** Explicit clock: 18 Nov 2026, 09:00 local, so "yesterday" is 2026-11-17. */
const NOW = new Date(2026, 10, 18, 9);
const YESTERDAY = '2026-11-17';
const BLANK = deepFreeze({
  mode: 'quick', text: '', title: '', moods: [], dreamDate: YESTERDAY, dateTouched: false,
  people: [], personDraft: '', place: '', tags: [], customTags: [], tagDraft: '', vividness: 3, lucid: false,
});
/** A Quick-view form that still holds values entered in the Detailed view, including unconfirmed input. */
const FULL = deepFreeze({
  ...BLANK, text: 'A heron in the hallway', title: 'Heron', moods: ['loved', 'eerie'], dreamDate: '2026-11-12', dateTouched: true,
  people: ['Ann'], personDraft: 'Bob, Ce', place: ' Old school ', tags: ['Water', 'Moth'], customTags: ['Moth'], tagDraft: 'Fog', vividness: 5, lucid: true,
});
const form = (over) => deepFreeze({ ...BLANK, ...over });

describe('Defaults and meaningful content', () => {
  test('DF1 a new form: yesterday, no feelings, vividness 3, not lucid, nothing typed (HR-DRAFT-01)', () => {
    assert.deepEqual(D.blankFields('quick', NOW), BLANK, 'HR-DRAFT-01 the Quick form defaults');
    assert.deepEqual(D.blankFields('detailed', NOW), { ...BLANK, mode: 'detailed' }, 'HR-DRAFT-01 the Detailed form has the same defaults');
    assert.equal(D.blankFields('quick', new Date(2026, 0, 1, 0, 5)).dreamDate, '2025-12-31', 'HR-DRAFT-01 yesterday from the explicit now, across New Year');
  });
  test('DF2 a view switch, whitespace or the default date alone is not worth keeping (HR-DRAFT-03, 04, 05)', () => {
    assert.equal(D.isMeaningful(form({ mode: 'detailed' }), NOW), false, 'HR-DRAFT-03 switching to Detailed alone');
    assert.equal(D.isMeaningful(form({ text: '   ', title: ' \n ' }), NOW), false, 'HR-DRAFT-04 whitespace text and title');
    assert.equal(D.isMeaningful(form({ personDraft: '  ', tagDraft: ' ', place: '   ' }), NOW), false, 'HR-DRAFT-04 whitespace in unconfirmed People/Tags and place');
    assert.equal(D.isMeaningful(form({ dateTouched: true }), NOW), false, 'HR-DRAFT-05 explicitly choosing the default date');
    assert.equal(D.isMeaningful(form({ dreamDate: '2026-11-10' }), NOW), false, 'HR-DRAFT-05 an untouched date never counts');
  });
  test('DF3 each optional field on its own makes the form worth keeping (HR-DRAFT-07…16)', () => {
    const cases = [
      ['HR-DRAFT-07', 'title', 't'], ['HR-DRAFT-08', 'moods', ['sad']], ['HR-DRAFT-09', 'people', ['Ann']], ['HR-DRAFT-10', 'personDraft', 'Bo'],
      ['HR-DRAFT-11', 'place', 'Lake'], ['HR-DRAFT-12', 'tags', ['Water']], ['HR-DRAFT-13', 'customTags', ['Moth']], ['HR-DRAFT-14', 'tagDraft', 'Fog'],
      ['HR-DRAFT-15', 'vividness', 5], ['HR-DRAFT-15', 'vividness', 1], ['HR-DRAFT-16', 'lucid', true],
    ];
    for (const [id, key, value] of cases) {
      assert.equal(D.isMeaningful(form({ [key]: value }), NOW), true, `${id} ${key} = ${JSON.stringify(value)} makes the form meaningful`);
    }
  });
  test('DF4 a deliberately chosen non-default date is worth keeping (HR-DRAFT-17)', () => {
    assert.equal(D.isMeaningful(form({ dateTouched: true, dreamDate: '2026-11-14' }), NOW), true, 'HR-DRAFT-17 three days before yesterday');
    assert.equal(D.isMeaningful(form({ dateTouched: true, dreamDate: '2026-11-18' }), NOW), true, 'HR-DRAFT-17 today, chosen');
  });
});

describe('Serialising and parsing drafts', () => {
  const draftOf = (fields, id = 'draft-1') => D.toDraft(fields, id, NOW);
  test('DF5 a full draft round-trips, including unconfirmed People/Tags kept while in the Quick view (HR-DRAFT-18)', () => {
    const draft = draftOf(FULL);
    assert.notEqual(draft.moods, FULL.moods, 'HR-DRAFT-18 the draft holds its own copies of the form arrays');
    const raw = D.serializeDraft(draft);
    const back = D.parseDraft(raw);
    assert.equal(back.kind, 'ok', 'HR-DRAFT-18 parses');
    assert.deepEqual(back.draft, {
      version: 1, draftId: 'draft-1', updatedAt: NOW.toISOString(), mode: 'quick', text: 'A heron in the hallway', title: 'Heron',
      moods: ['loved', 'eerie'], dreamDate: '2026-11-12', dateTouched: true, people: ['Ann'], personDraft: 'Bob, Ce', place: ' Old school ',
      tags: ['Water', 'Moth'], customTags: ['Moth'], tagDraft: 'Fog', vividness: 5, lucid: true,
    }, 'HR-DRAFT-18 every field, version, draftId and updatedAt survive exactly');
    assert.equal(D.serializeDraft(back.draft), raw, 'HR-DRAFT-18 re-serialising gives the same text');
  });
  test('DF6 the order of feelings is preserved (HR-DRAFT-19)', () => {
    const back = D.parseDraft(D.serializeDraft(draftOf(form({ moods: ['guilty', 'sad', 'loved'] }))));
    assert.deepEqual(back.draft.moods, ['guilty', 'sad', 'loved'], 'HR-DRAFT-19 primary first, order kept');
  });
  test('DF7 a draft may have no feelings and only a few characters (HR-DRAFT-20)', () => {
    const back = D.parseDraft(D.serializeDraft(draftOf(form({ text: 'ab' }), 'd0')));
    assert.equal(back.kind, 'ok', 'HR-DRAFT-20 accepted as a draft');
    assert.deepEqual([back.draft.moods, back.draft.text], [[], 'ab'], 'HR-DRAFT-20 zero moods and incomplete text kept');
  });
  test('DF8 only a missing value reads as no draft; an empty string is unreadable (HR-DRAFT-21)', () => {
    assert.deepEqual(D.parseDraft(null), { kind: 'none' }, 'HR-DRAFT-21 null (missing key) is none');
    assert.deepEqual(D.parseDraft(undefined), { kind: 'none' }, 'HR-DRAFT-21 undefined is none');
    assert.equal(D.parseDraft('').kind, 'invalid', 'HR-DRAFT-21 an empty stored string is not a missing key');
  });
  test('DF9 malformed or unsupported drafts are invalid and keep their exact raw text (HR-DRAFT-22)', () => {
    const good = JSON.parse(D.serializeDraft(draftOf(FULL)));
    const json = (over) => JSON.stringify({ ...good, ...over });
    const cases = [
      ['invalid JSON', '{', 'not JSON'],
      ['a JSON array', '[]', 'not an object'],
      ['a JSON string', '"x"', 'not an object'],
      ['an unsupported version', json({ version: 2 }), 'unsupported version'],
      ['an empty draftId', json({ draftId: '' }), null],
      ['four moods', json({ moods: ['sad', 'loved', 'eerie', 'angry'] }), null],
      ['a duplicate mood', json({ moods: ['sad', 'sad'] }), null],
      ['an unsupported mood', json({ moods: ['happy'] }), null],
      ['an impossible date', json({ dreamDate: '2026-02-30' }), null],
      ['an unknown mode', json({ mode: 'voice' }), null],
      ['people as a string', json({ people: 'Ann' }), null],
      ['vividness 9', json({ vividness: 9 }), null],
    ];
    // Phase 3.1.5 expectation change: the 13th archived case, "an unreadable updatedAt", is no
    // longer invalid. The timestamp is display-only, so it must not make an otherwise recoverable
    // dream unrecoverable; such a draft loads and shows Unknown Date (asserted below and in DR3).
    assert.equal(cases.length, 12, 'HR-DRAFT-22 the archived cases that still make a draft invalid (13 − updatedAt)');
    for (const [what, raw, reason] of cases) {
      const r = D.parseDraft(raw);
      assert.equal(r.kind, 'invalid', `HR-DRAFT-22 ${what} is invalid`);
      assert.equal(r.raw, raw, `HR-DRAFT-22 ${what} keeps the exact raw text`);
      if (reason) assert.equal(r.reason, reason, `HR-DRAFT-22 ${what} is reported as ${reason}`);
      else assert.ok(!['not JSON', 'not an object', 'unsupported version'].includes(r.reason), `HR-DRAFT-22 ${what} is a malformed field`);
    }
    for (const updatedAt of ['x', '2026-02-30T10:00:00.000Z', 0, undefined]) {
      const r = D.parseDraft(json({ updatedAt }));
      assert.equal(r.kind, 'ok', `updatedAt ${updatedAt} alone does not make the draft unrecoverable`);
      assert.equal(r.draft.text, good.text, 'the dream itself loads exactly');
      assert.equal(D.draftPreview(r.draft).savedAt, 'Unknown Date', 'and its save time shows Unknown Date');
    }
  });
  test('DF10 an older draft without the optional detail fields loads with their defaults (HR-DRAFT-23)', () => {
    const older = { version: 1, draftId: 'old', updatedAt: NOW.toISOString(), mode: 'detailed', text: 'Only core fields', title: '', moods: ['curious'], dreamDate: '2026-11-10' };
    assert.deepEqual(D.parseDraft(JSON.stringify(older)), {
      kind: 'ok',
      draft: { ...older, dateTouched: false, people: [], personDraft: '', place: '', tags: [], customTags: [], tagDraft: '', vividness: 3, lucid: false },
    }, 'HR-DRAFT-23 missing optional fields take the documented defaults');
  });
});

describe('Recovery preview', () => {
  const draft = deepFreeze(D.toDraft(FULL, 'draft-1', NOW));
  test('DF11 without a title, the preview shows an excerpt and the English mode label (HR-DRAFT-24)', () => {
    const quick = D.draftPreview({ ...draft, title: '' });
    assert.deepEqual([quick.heading, quick.isTitle, quick.modeLabel], ['A heron in the hallway', false, 'Quick record'], 'HR-DRAFT-24 excerpt, not a title, Quick record');
    assert.equal(D.draftPreview({ ...draft, title: '', mode: 'detailed' }).modeLabel, 'Detailed record', 'HR-DRAFT-24 Detailed record');
  });
  test('DF12 the preview prefers the title and truncates long text; the draft is only read (HR-DRAFT-25)', () => {
    const before = JSON.stringify(draft);
    const titled = D.draftPreview(draft);
    assert.deepEqual([titled.heading, titled.isTitle], ['Heron', true], 'HR-DRAFT-25 the title is the heading');
    assert.equal(D.draftPreview({ ...draft, title: '  ' }).isTitle, false, 'HR-DRAFT-25 a blank title is not a title');
    const long = D.draftPreview({ ...draft, title: '', text: 'x'.repeat(200) });
    assert.equal(long.heading, `${'x'.repeat(90)}…`, 'HR-DRAFT-25 long text is cut at 90 characters with an ellipsis');
    assert.equal(D.draftPreview({ ...draft, title: '', text: 'y'.repeat(90) }).heading, 'y'.repeat(90), 'HR-DRAFT-25 exactly 90 characters are not cut');
    assert.equal(JSON.stringify(draft), before, 'HR-DRAFT-25 display only: the draft is unchanged');
  });
});

describe('Saving: unconfirmed input and the new-dream input', () => {
  test('DF13 unconfirmed People and Tags are committed on save, without duplicates (HR-DRAFT-26)', () => {
    const committed = D.commitPending(FULL);
    assert.deepEqual(committed.people, ['Ann', 'Bob', 'Ce'], 'HR-DRAFT-26 comma-separated people added after the confirmed ones');
    assert.deepEqual(committed.tags, ['Water', 'Moth', 'Fog'], 'HR-DRAFT-26 the unconfirmed tag is added');
    assert.deepEqual(committed.customTags, ['Moth', 'Fog'], 'HR-DRAFT-26 a new tag becomes a custom tag');
    assert.deepEqual([committed.personDraft, committed.tagDraft], ['', ''], 'HR-DRAFT-26 the pending inputs are cleared');
    const dup = D.commitPending(form({ people: ['Ann'], personDraft: 'ann, ANN , Dee,, ', tags: ['Water'], customTags: ['Moth'], tagDraft: 'water, garden, moth' }));
    assert.deepEqual(dup.people, ['Ann', 'Dee'], 'HR-DRAFT-26 case-insensitive duplicates and empty entries are ignored');
    assert.deepEqual(dup.tags, ['Water', 'Garden', 'Moth'], 'HR-DRAFT-26 known labels keep their spelling (suggested Garden, custom Moth)');
    assert.deepEqual(dup.customTags, ['Moth'], 'HR-DRAFT-26 suggested tags never become custom tags');
    assert.equal(FULL.personDraft, 'Bob, Ce', 'HR-DRAFT-26 the original form is unchanged');
  });
  test('DF14 Detailed values are kept when saving from the Quick view (HR-DRAFT-27)', () => {
    const input = D.buildDreamInput(D.commitPending(FULL), 'draft-1');
    assert.deepEqual(input, {
      text: 'A heron in the hallway', moods: ['loved', 'eerie'], title: 'Heron', dreamDate: '2026-11-12', draftId: 'draft-1',
      details: { people: ['Ann', 'Bob', 'Ce'], place: 'Old school', tags: ['Water', 'Moth', 'Fog'], vividness: 5, lucid: true },
    }, 'HR-DRAFT-27 details (place trimmed), mood order, date and draftId');
    assert.notEqual(input.moods, FULL.moods, 'HR-DRAFT-27 the input holds its own mood array');
  });
  test('DF15 a Quick-only entry stores no details (HR-DRAFT-28)', () => {
    const input = D.buildDreamInput(form({ text: 'quick only', moods: ['sad'] }), 'q');
    assert.equal(input.details, undefined, 'HR-DRAFT-28 no details object');
    assert.deepEqual([input.moods, input.dreamDate, input.draftId], [['sad'], YESTERDAY, 'q'], 'HR-DRAFT-28 moods, date and draftId');
  });
  test('DF16 a Detailed entry without detail input keeps the earlier shape {vividness, lucid} (HR-DRAFT-29)', () => {
    assert.deepEqual(D.buildDreamInput(form({ mode: 'detailed', text: 'x y z', moods: ['sad'] }), 'q').details, { vividness: 3, lucid: false },
      'HR-DRAFT-29 vividness and lucid only');
  });
});
