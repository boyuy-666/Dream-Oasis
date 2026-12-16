// Phase 3.1.2: the permanent dream store (src/utils/dreamStore.ts createDreamStore) against
// injected storage. These are integration tests of the production persistence module: loading,
// the ordered create / edit / delete queue, idempotent creation and failure handling run through
// the real code, with tests/helpers/storage.js controllableStorage standing in for AsyncStorage.
// Migrates the deferred HR-EDIT-07 and HR-DEL-10a (docs/historical-regression/check-mapping.tsv).
// Boundary:
// - controllableStorage models failure-before-mutation: an injected failure never changes stored
//   data. Real AsyncStorage writes interrupted by the OS are not modelled, so these tests do not
//   prove survival of partial native writes.
// - They do not render DreamsProvider, the root layout or any screen (device validation covers
//   the error screen, splash and navigation).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { controllableStorage } = require('../helpers/storage');
const { flush, waitFor } = require('../helpers/async');
const { CARDS, deepFreeze, makeDream, makeLegacyDream } = require('../fixtures/dreams');
const { createDreamStore, DREAMS_KEY } = require('@/utils/dreamStore');

const OTHER_KEY = 'dream-oasis:new-dream-draft:v1';
const OTHER_VALUE = '{"untouched":true}';
const NOW = new Date(2026, 10, 18, 9);
const now = () => NOW;
const ASYNC = { timeout: 5000 };

const OLD = makeDream({ id: '1700000000000', createdAt: '2023-11-14T22:13:20.000Z', dreamDate: '2023-11-14', card: CARDS.epic, title: 'Heron', draftId: 'draft-old' });
const LEGACY = makeLegacyDream({ id: '1690000000000', createdAt: '2023-07-22T04:26:40.000Z', card: CARDS.legendary });
const SAMPLE = deepFreeze([makeDream({ id: 's1', createdAt: '2026-11-17T09:00:00.000Z', card: CARDS.rare })]);
const input = (over = {}) => ({ text: 'A lantern floated over the orchard.', moods: ['curious'], dreamDate: '2026-11-17', draftId: 'draft-new', ...over });

/** Storage holding `dreams` (as JSON) plus an unrelated key that must never change. */
function world(dreams, extra = {}) {
  const initial = { [OTHER_KEY]: OTHER_VALUE, ...extra };
  if (dreams !== undefined) initial[DREAMS_KEY] = typeof dreams === 'string' ? dreams : JSON.stringify(dreams);
  const s = controllableStorage(initial);
  const store = createDreamStore(s, { samples: () => SAMPLE });
  return { s, store };
}
const stored = (s) => JSON.parse(s.data.get(DREAMS_KEY));
const writes = (s) => s.log.filter((e) => e.op === 'setItem' && e.key === DREAMS_KEY);
const unrelatedUntouched = (s) => assert.equal(s.data.get(OTHER_KEY), OTHER_VALUE, 'an unrelated key is never touched');

describe('Loading a stored collection', () => {
  test('PS1 a stored collection loads exactly as stored, legacy records included, and nothing is written', ASYNC, async () => {
    const { s, store } = world([OLD, LEGACY]);
    const state = await store.load();
    assert.equal(state.status, 'ready');
    assert.deepEqual(state.dreams, [OLD, LEGACY]);
    assert.deepEqual(writes(s), [], 'loading never writes an existing collection');
    unrelatedUntouched(s);
    assert.equal(s.pending(), 0);
  });

  test('PS2 HR-DEL-10a: a stored empty collection "[]" loads as empty; no samples are shown or written', ASYNC, async () => {
    const { s, store } = world('[]');
    const state = await store.load();
    assert.equal(state.status, 'ready', 'HR-DEL-10a ready');
    assert.deepEqual(state.dreams, [], 'HR-DEL-10a stored "[]" loads as an empty collection');
    await flush();
    assert.equal(s.data.get(DREAMS_KEY), '[]', 'HR-DEL-10a the stored empty collection is unchanged');
    assert.deepEqual(writes(s), []);
  });

  test('PS3 a genuinely missing key is a first launch: the samples are shown and written once', ASYNC, async () => {
    const { s, store } = world(undefined);
    await store.load();
    await waitFor(() => s.data.has(DREAMS_KEY), 'the first-launch samples are written');
    assert.equal(store.getState().status, 'ready');
    assert.deepEqual(store.getState().dreams, SAMPLE);
    assert.deepEqual(stored(s), SAMPLE);
    assert.equal(writes(s).length, 1);
    unrelatedUntouched(s);
  });

  test('PS4 load is safe to call repeatedly: one read, the same state', ASYNC, async () => {
    const { s, store } = world([OLD]);
    const [a, b] = await Promise.all([store.load(), store.load()]);
    const c = await store.load();
    assert.equal(a, b);
    assert.equal(b, c);
    assert.equal(s.log.filter((e) => e.op === 'getItem').length, 1);
  });
});

describe('Creating, editing and deleting', () => {
  test('PS5 creation stores the new dream first, with its draftId; a retry with the same draftId neither duplicates nor re-rolls', ASYNC, async () => {
    const { s, store } = world([OLD]);
    await store.load();
    const dream = await store.addDream(input(), now);
    assert.equal(dream.draftId, 'draft-new');
    assert.deepEqual(stored(s), [dream, OLD], 'stored first; the existing record is unchanged');
    assert.deepEqual(store.getState().dreams, stored(s), 'state equals what storage accepted');
    const again = await store.addDream(input({ text: 'Different words on retry.' }), now);
    assert.deepEqual(again, dream, 'the committed dream is returned as-is');
    assert.equal(stored(s).length, 2, 'no duplicate');
    assert.equal(writes(s).length, 1, 'the retry writes nothing');
    assert.equal(store.isDraftCommitted('draft-new'), true);
    assert.equal(store.isDraftCommitted('draft-unknown'), false);
  });

  test('PS6 HR-EDIT-07: editing replaces the record in place; no duplicate, same count, identity and card kept', ASYNC, async () => {
    const { s, store } = world([OLD, LEGACY]);
    await store.load();
    const edited = await store.updateDream(OLD.id, { text: 'The heron came back at dawn.', title: 'Dawn heron' });
    const list = stored(s);
    assert.equal(list.length, 2, 'HR-EDIT-07 count unchanged');
    assert.equal(list.filter((d) => d.id === OLD.id).length, 1, 'HR-EDIT-07 no duplicate record');
    assert.equal(list[0].text, 'The heron came back at dawn.', 'HR-EDIT-07 the record was replaced in place');
    assert.equal(list[0].title, 'Dawn heron');
    assert.equal(edited.id, OLD.id);
    assert.equal(edited.createdAt, OLD.createdAt);
    assert.deepEqual(edited.card, OLD.card, 'the generated card, with its rarity, is unchanged');
    assert.deepEqual(list[1], LEGACY, 'the other record is unchanged (legacy shape kept)');
    assert.deepEqual(store.getState().dreams, list);
  });

  test('PS7 deleting removes exactly one record; deleting the last one stores "[]" and a reload shows an empty collection (HR-DEL-10a)', ASYNC, async () => {
    const { s, store } = world([OLD, LEGACY]);
    await store.load();
    await store.deleteDream(LEGACY.id);
    assert.deepEqual(stored(s), [OLD]);
    await store.deleteDream(OLD.id);
    assert.equal(s.data.get(DREAMS_KEY), '[]', 'HR-DEL-10a deleting the last dream stores an empty collection');
    const reloaded = createDreamStore(s, { samples: () => SAMPLE });
    const state = await reloaded.load();
    assert.deepEqual(state.dreams, [], 'HR-DEL-10a after a relaunch the collection stays empty (no samples)');
    await assert.rejects(store.deleteDream('missing'), /not found/);
  });

  test('PS8 changes run strictly in order: each starts from the previous result, and state follows storage', ASYNC, async () => {
    const { s, store } = world([OLD, LEGACY]);
    await store.load();
    const h = s.hold('setItem', { key: DREAMS_KEY });
    const created = store.addDream(input(), now);
    await h.reached;
    const edited = store.updateDream(OLD.id, { text: 'Edited while a save was in flight.' });
    const deleted = store.deleteDream(LEGACY.id);
    await flush();
    assert.deepEqual(store.getState().dreams, [OLD, LEGACY], 'nothing is committed before storage accepts it');
    h.release();
    const dream = await created;
    await edited;
    await deleted;
    const list = stored(s);
    assert.deepEqual(list.map((d) => d.id), [dream.id, OLD.id], 'create, then edit, then delete, each on the latest list');
    assert.equal(list[1].text, 'Edited while a save was in flight.');
    assert.deepEqual(store.getState().dreams, list);
    assert.equal(writes(s).length, 3);
  });

  test('PS9 a failed write rejects and changes nothing; the queue keeps working', ASYNC, async () => {
    const { s, store } = world([OLD]);
    await store.load();
    s.fail('setItem', { key: DREAMS_KEY });
    await assert.rejects(store.addDream(input(), now), /injected setItem failure/);
    assert.deepEqual(stored(s), [OLD], 'storage unchanged');
    assert.deepEqual(store.getState().dreams, [OLD], 'state unchanged');
    assert.equal(store.isDraftCommitted('draft-new'), false);
    s.fail('setItem', { key: DREAMS_KEY });
    await assert.rejects(store.updateDream(OLD.id, { text: 'Not saved.' }));
    s.fail('setItem', { key: DREAMS_KEY });
    await assert.rejects(store.deleteDream(OLD.id));
    assert.deepEqual(stored(s), [OLD]);
    const dream = await store.addDream(input(), now);
    assert.deepEqual(stored(s), [dream, OLD], 'a later change still runs normally');
    assert.equal(s.pending(), 0);
  });

  test('PS10 one creation at a time, and one deletion per dream at a time', ASYNC, async () => {
    const { s, store } = world([OLD]);
    await store.load();
    const h = s.hold('setItem', { key: DREAMS_KEY });
    const first = store.addDream(input(), now);
    await h.reached;
    await assert.rejects(store.addDream(input({ draftId: 'draft-other' }), now), /already being saved/);
    h.release();
    await first;
    const h2 = s.hold('setItem', { key: DREAMS_KEY });
    const del = store.deleteDream(OLD.id);
    await h2.reached;
    await assert.rejects(store.deleteDream(OLD.id), /already being deleted/);
    h2.release();
    await del;
    assert.equal(stored(s).length, 1);
  });

  test('PS11 invalid input is refused before anything is written', ASYNC, async () => {
    const { s, store } = world([OLD]);
    await store.load();
    await assert.rejects(store.addDream(input({ moods: [] }), now));
    await assert.rejects(store.addDream(input({ text: 'ab' }), now));
    await assert.rejects(store.updateDream('missing', { text: 'Nothing.' }), /not found/);
    assert.deepEqual(writes(s), []);
    assert.deepEqual(stored(s), [OLD]);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 3.1.3: safe initialization. A failed or unreadable load never shows samples, never writes,
// and blocks every change until a Retry has read the stored collection successfully.
// ---------------------------------------------------------------------------------------------

const { DreamStoreUnavailableError, isUsableRecord, parseStoredDreams } = require('@/utils/dreamStore');

/** Every write or removal of any key, successful or not. */
const anyWrites = (s) => s.log.filter((e) => e.op !== 'getItem');
/** Asserts the failed state: reason, no dreams, nothing written, the stored value unchanged. */
function assertFailedSafely(s, store, reason, storedValue) {
  const state = store.getState();
  assert.equal(state.status, 'failed', `${reason}: failed`);
  assert.equal(state.failure.reason, reason);
  assert.deepEqual(state.dreams, [], `${reason}: no samples and no partial list in place of the stored data`);
  assert.deepEqual(anyWrites(s), [], `${reason}: nothing written or removed`);
  if (storedValue === undefined) assert.equal(s.data.has(DREAMS_KEY), false, `${reason}: the key is still missing`);
  else assert.equal(s.data.get(DREAMS_KEY), storedValue, `${reason}: the stored value is unchanged`);
  unrelatedUntouched(s);
}
/** Every change is refused with DreamStoreUnavailableError, and nothing is written. */
async function assertChangesBlocked(s, store, label) {
  const before = anyWrites(s).length;
  await assert.rejects(store.addDream(input(), now), DreamStoreUnavailableError, `${label}: create refused`);
  await assert.rejects(store.updateDream(OLD.id, { text: 'Never written.' }), DreamStoreUnavailableError, `${label}: edit refused`);
  await assert.rejects(store.deleteDream(OLD.id), DreamStoreUnavailableError, `${label}: delete refused`);
  assert.throws(() => store.isDraftCommitted('draft-old'), DreamStoreUnavailableError, `${label}: no stale-draft check against an unverified list`);
  await flush();
  assert.equal(anyWrites(s).length, before, `${label}: nothing written`);
}

describe('Unreadable storage fails safely', () => {
  for (const [label, raw, reason] of [
    ['an empty string', '', 'empty'],
    ['malformed JSON', '[{"id":"1700000000000",', 'json'],
    ['whitespace', '   ', 'json'],
    ['JSON null', 'null', 'not-array'],
    ['a JSON object', '{"dreams":[]}', 'not-array'],
    ['a JSON number', '42', 'not-array'],
    ['a JSON string', '"[]"', 'not-array'],
  ]) {
    test(`PS12 ${label} is never treated as a missing key: failed, no samples, nothing written`, ASYNC, async () => {
      const { s, store } = world(raw);
      const state = await store.load();
      assert.equal(state, store.getState());
      assertFailedSafely(s, store, reason, raw);
      await assertChangesBlocked(s, store, label);
      assert.equal(s.pending(), 0);
    });
  }

  test('PS13 a structurally unusable record fails the whole load (no filtering), with its index; storage unchanged', ASYNC, async () => {
    const { card: _card, ...noCard } = OLD;
    for (const [label, bad] of [
      ['no card', noCard],
      ['a numeric id', { ...OLD, id: 17 }],
      ['an empty id', { ...OLD, id: '' }],
      ['non-string text', { ...OLD, text: null }],
      ['non-string createdAt', { ...OLD, createdAt: 1700000000000 }],
      ['a numeric title', { ...OLD, title: 5 }],
      ['card symbols not a list', { ...OLD, card: { ...CARDS.common, symbols: 'Door' } }],
      ['a card without a rarity', { ...OLD, card: { ...CARDS.common, rarity: undefined } }],
      ['null', null],
      ['a list', [OLD]],
    ]) {
      const raw = JSON.stringify([LEGACY, bad]);
      const { s, store } = world(raw);
      await store.load();
      assertFailedSafely(s, store, 'record', raw);
      assert.equal(store.getState().failure.index, 1, `${label}: the unusable record is identified`);
      await assertChangesBlocked(s, store, label);
    }
  });

  // PS14 (revised in Phase 3.1.4): duplicate ids and an unsupported rarity were accepted here in
  // 3.1.3. The approved 3.1.4 policy classifies them as structurally unsafe (an edit or delete
  // would be ambiguous; an unknown rarity cannot be rendered), so they moved to PS27 and PS28,
  // which assert that they fail safely. Every record that remains here is still a display
  // anomaly that loads unchanged. `draftId: undefined` keeps the copies of OLD from sharing
  // its draftId (shared non-empty draftIds are now also refused, PS29).
  test('PS14 recoverable or questionable records still load exactly as stored and are never repaired', ASYNC, async () => {
    const odd = [
      { ...LEGACY, id: 'legacy-mood-only' },
      { ...OLD, id: 'bad-date', dreamDate: '2023-02-30', draftId: undefined },
      { ...OLD, id: 'bad-created', createdAt: 'not a date', dreamDate: undefined, draftId: undefined },
      { ...OLD, id: 'bad-motif', motif: 'volcano', draftId: undefined },
      { ...OLD, id: 'mood-mismatch', mood: 'sad', moods: ['joyful', 'sad'], draftId: undefined },
      { ...OLD, id: 'unknown-mood', mood: 'wistful', moods: ['wistful'], draftId: undefined },
      { ...OLD, id: 'extra-fields', futureField: { kept: true }, draftId: undefined },
    ];
    const raw = JSON.stringify(odd);
    const { s, store } = world(raw);
    const state = await store.load();
    assert.equal(state.status, 'ready');
    assert.deepEqual(state.dreams, JSON.parse(raw), 'loaded exactly as stored: no date, mood, motif or field changes');
    assert.deepEqual(anyWrites(s), [], 'loading writes nothing back');
    assert.equal(s.data.get(DREAMS_KEY), raw);
  });

  test('PS15 a rejected read fails safely; the stored data is untouched and changes are refused', ASYNC, async () => {
    const raw = JSON.stringify([OLD, LEGACY]);
    const { s, store } = world(raw);
    s.fail('getItem', { key: DREAMS_KEY });
    await store.load();
    assertFailedSafely(s, store, 'read', raw);
    await assertChangesBlocked(s, store, 'read failure');
    assert.equal(s.pending(), 0);
  });

  test('PS16 a failed first-launch write fails the load (not ready, no samples in memory); Retry writes the same samples once', ASYNC, async () => {
    const { s, store } = world(undefined);
    s.fail('setItem', { key: DREAMS_KEY });
    await store.load();
    const state = store.getState();
    assert.equal(state.status, 'failed');
    assert.equal(state.failure.reason, 'seed-write');
    assert.deepEqual(state.dreams, []);
    assert.equal(s.data.has(DREAMS_KEY), false, 'still missing: nothing was stored');
    await assertChangesBlocked(s, store, 'seed-write failure');
    const retried = await store.load();
    assert.equal(retried.status, 'ready');
    assert.deepEqual(retried.dreams, SAMPLE);
    assert.deepEqual(stored(s), SAMPLE);
    assert.equal(writes(s).filter((e) => e.ok).length, 1, 'written exactly once');
  });
});

describe('Retry and repeated initialization', () => {
  test('PS17 Retry after a temporary read failure loads the original records exactly: no new cards, no rarity change, nothing written', ASYNC, async () => {
    const raw = JSON.stringify([OLD, LEGACY]);
    const { s, store } = world(raw);
    s.fail('getItem', { key: DREAMS_KEY, times: 2 });
    await store.load();
    assert.equal(store.getState().status, 'failed');
    await store.load();
    assert.equal(store.getState().status, 'failed', 'a Retry that fails again stays failed');
    const state = await store.load();
    assert.equal(state.status, 'ready');
    assert.equal(state.failure, undefined);
    assert.deepEqual(state.dreams, [OLD, LEGACY], 'the original records, cards and rarities');
    assert.deepEqual(anyWrites(s), [], 'nothing written at any point');
    assert.equal(s.data.get(DREAMS_KEY), raw);
    const dream = await store.addDream(input(), now);
    assert.deepEqual(stored(s), [dream, OLD, LEGACY], 'changes work after a successful Retry, on the original list');
  });

  test('PS18 while a Retry runs: status is loading, the earlier failure is kept for the UI, and changes are refused', ASYNC, async () => {
    const raw = JSON.stringify([OLD]);
    const { s, store } = world(raw);
    s.fail('getItem', { key: DREAMS_KEY });
    await store.load();
    const seen = [];
    const unsubscribe = store.subscribe(() => seen.push(store.getState().status));
    const h = s.hold('getItem', { key: DREAMS_KEY });
    const retry = store.load();
    await h.reached;
    assert.equal(store.getState().status, 'loading');
    assert.equal(store.getState().failure.reason, 'read', 'the error screen stays up while retrying');
    await assertChangesBlocked(s, store, 'during a Retry');
    h.release();
    await retry;
    unsubscribe();
    assert.deepEqual(seen, ['loading', 'ready'], 'listeners see loading, then ready');
    assert.deepEqual(store.getState().dreams, [OLD]);
  });

  test('PS19 overlapping loads and Retries share one read; once ready, later loads never re-read or replace newer state', ASYNC, async () => {
    const { s, store } = world([OLD]);
    const h = s.hold('getItem', { key: DREAMS_KEY });
    const first = store.load();
    await h.reached;
    const second = store.load();
    const third = store.load();
    await assertChangesBlocked(s, store, 'before the first load finished');
    h.release();
    const [a, b, c] = await Promise.all([first, second, third]);
    assert.equal(a, b);
    assert.equal(b, c);
    assert.equal(s.log.filter((e) => e.op === 'getItem').length, 1, 'one read for overlapping calls');
    const dream = await store.addDream(input(), now);
    s.data.set(DREAMS_KEY, JSON.stringify([OLD])); // an older value appearing underneath
    const later = await store.load();
    assert.deepEqual(later.dreams, [dream, OLD], 'a later load returns the newer committed state; no stale re-read');
    assert.equal(s.log.filter((e) => e.op === 'getItem').length, 1);
  });

  test('PS20 overlapping Retries after a failure share one read', ASYNC, async () => {
    const { s, store } = world([OLD]);
    s.fail('getItem', { key: DREAMS_KEY });
    await store.load();
    const h = s.hold('getItem', { key: DREAMS_KEY });
    const r1 = store.load();
    await h.reached;
    const r2 = store.load();
    h.release();
    assert.equal(await r1, await r2);
    assert.equal(s.log.filter((e) => e.op === 'getItem').length, 2, 'the failed read and one shared Retry read');
    assert.equal(store.getState().status, 'ready');
  });

  test('PS21 a second store on the same storage (provider remount with a new instance) does not change stored data', ASYNC, async () => {
    const raw = '{not json';
    const { s, store } = world(raw);
    await store.load();
    const again = createDreamStore(s, { samples: () => SAMPLE });
    await again.load();
    assert.equal(again.getState().status, 'failed');
    assert.equal(s.data.get(DREAMS_KEY), raw);
    assert.deepEqual(anyWrites(s), []);
  });

  test('PS22 changes requested before any load are refused', ASYNC, async () => {
    const { s, store } = world([OLD]);
    assert.equal(store.getState().status, 'loading');
    await assertChangesBlocked(s, store, 'before load');
    assert.deepEqual(s.log, [], 'storage not even read');
  });
});

describe('Record usability check (pure)', () => {
  test('PS23 isUsableRecord accepts current and legacy records and rejects structurally unusable ones; parseStoredDreams classifies', () => {
    assert.equal(isUsableRecord(OLD), true);
    assert.equal(isUsableRecord(LEGACY), true);
    assert.equal(isUsableRecord({ ...OLD, card: { ...OLD.card, glyph: undefined } }), true, 'glyph is not required');
    assert.equal(isUsableRecord({ ...OLD, card: { ...OLD.card, symbols: [] } }), true);
    assert.equal(isUsableRecord({ ...OLD, card: { ...OLD.card, symbols: [1] } }), false);
    assert.equal(isUsableRecord('text'), false);
    assert.deepEqual(parseStoredDreams('[]'), { ok: true, dreams: [] });
    assert.deepEqual(parseStoredDreams(''), { ok: false, reason: 'empty' });
    assert.deepEqual(parseStoredDreams('[1]'), { ok: false, reason: 'record', index: 0 });
  });
});

describe('Retry re-entry (closure follow-up)', () => {
  const reads = (s) => s.log.filter((e) => e.op === 'getItem').length;

  test('PS24 a subscriber that calls load() synchronously when a Retry starts shares the in-flight Retry: one Retry read', ASYNC, async () => {
    const { s, store } = world([OLD]);
    s.fail('getItem', { key: DREAMS_KEY });
    await store.load();
    assert.equal(store.getState().status, 'failed');
    const h = s.hold('getItem', { key: DREAMS_KEY });
    const reentrant = [];
    const unsubscribe = store.subscribe(() => {
      if (store.getState().status === 'loading') reentrant.push(store.load());
    });
    const retry = store.load();
    assert.equal(reentrant.length, 1, 'the subscriber saw loading and called load() synchronously');
    assert.equal(reentrant[0], retry, 'it received the same in-flight Retry');
    assert.equal(store.load(), retry, 'a later concurrent caller shares it too');
    await h.reached;
    h.release();
    const [a, b] = await Promise.all([retry, reentrant[0]]);
    unsubscribe();
    assert.equal(a, b);
    assert.equal(a.status, 'ready');
    assert.deepEqual(a.dreams, [OLD], 'the original records');
    assert.equal(reads(s), 2, 'the failed read and exactly one Retry read');
    assert.deepEqual(anyWrites(s), []);
    assert.equal(s.pending(), 0);
  });

  test('PS25 re-entry when a load settles starts no second concurrent read; a ready store is never re-read; changes still work', ASYNC, async () => {
    const { s, store } = world([OLD]);
    s.fail('getItem', { key: DREAMS_KEY });
    const seen = [];
    const unsubscribe = store.subscribe(() => { seen.push([store.getState().status, store.load()]); });
    const first = await store.load();
    assert.equal(first.status, 'failed');
    assert.equal(reads(s), 1, 'a subscriber reacting to the failure does not start a read while the attempt is settling');
    const ready = await store.load();
    assert.equal(ready.status, 'ready');
    assert.equal(reads(s), 2);
    await Promise.all(seen.map(([, p]) => p));
    const dream = await store.addDream(input(), now);
    unsubscribe();
    assert.equal(reads(s), 2, 'notifications while ready never re-read storage');
    assert.deepEqual(stored(s), [dream, OLD], 'the committed change is kept; no stale load replaced it');
    assert.deepEqual(store.getState().dreams, stored(s));
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 3.1.4: stored record validation. Unsafe or ambiguous records fail the whole load (the
// original value is kept; nothing is filtered, repaired or written); display anomalies load
// unchanged; a change that would produce an unsafe collection is refused before any write.
// ---------------------------------------------------------------------------------------------

const { DreamIntegrityError, findCollectionProblem } = require('@/utils/dreamStore');

describe('Stored record validation (Phase 3.1.4)', () => {
  /** Loads `records` and asserts a safe failure with `reason` at `index`. */
  async function assertRefused(records, reason, index, label) {
    const raw = JSON.stringify(records);
    const { s, store } = world(raw);
    await store.load();
    assertFailedSafely(s, store, reason, raw);
    assert.equal(store.getState().failure.index, index, `${label}: the offending record is identified`);
    await assertChangesBlocked(s, store, label);
  }

  test('PS26 malformed details fail the whole load; storage unchanged; changes refused', ASYNC, async () => {
    for (const [label, details] of [
      ['details is a list', ['Ann']],
      ['details is null', null],
      ['details is text', 'Ann, garden'],
      ['people is text', { people: 'Ann' }],
      ['people holds a number', { people: ['Ann', 2] }],
      ['tags is text', { tags: 'garden' }],
      ['tags holds null', { tags: [null] }],
      ['place is a number', { place: 7 }],
      ['vividness is text', { vividness: '3' }],
      ['vividness is null', { vividness: null }],
      ['lucid is text', { lucid: 'yes' }],
    ]) {
      await assertRefused([LEGACY, { ...OLD, details }], 'record', 1, label);
    }
  });

  test('PS27 an unsupported rarity fails the whole load; it is never shown as, or replaced by, another rarity', ASYNC, async () => {
    for (const rarity of ['mythic', 'Rare', '', 1]) {
      await assertRefused([{ ...OLD, card: { ...CARDS.common, rarity } }, LEGACY], 'record', 0, `rarity ${JSON.stringify(rarity)}`);
    }
    const { card: { rarity: _omit, ...noRarity } } = OLD;
    await assertRefused([{ ...OLD, card: noRarity }], 'record', 0, 'no rarity');
  });

  test('PS28 duplicate dream ids fail the whole load (no merge, dedup or deletion); storage unchanged', ASYNC, async () => {
    const twin = { ...OLD, text: 'Same id, different dream.', draftId: undefined };
    await assertRefused([OLD, LEGACY, twin], 'duplicate-id', 2, 'duplicate ids');
  });

  test('PS29 duplicate non-empty draftIds fail the whole load; absent or empty draftIds are not ambiguous; a non-string draftId is unusable', ASYNC, async () => {
    const other = makeDream({ id: '1700000001000', createdAt: '2023-11-14T22:30:00.000Z', draftId: 'draft-old' });
    await assertRefused([OLD, other], 'duplicate-draft-id', 1, 'shared draftId');
    await assertRefused([{ ...OLD, draftId: 17 }], 'record', 0, 'numeric draftId');
    const fine = [
      { ...OLD, draftId: undefined },
      makeDream({ id: 'a', createdAt: '2023-11-15T00:00:00.000Z' }),
      makeDream({ id: 'b', createdAt: '2023-11-16T00:00:00.000Z', draftId: '' }),
      makeDream({ id: 'c', createdAt: '2023-11-17T00:00:00.000Z', draftId: '' }),
    ];
    const { s, store } = world(fine);
    assert.equal((await store.load()).status, 'ready');
    assert.deepEqual(anyWrites(s), []);
  });

  test('PS30 valid current, legacy and partial historical records load unchanged, with optional fields absent', ASYNC, async () => {
    const records = [
      OLD,
      LEGACY,
      makeDream({ id: 'no-details', createdAt: '2026-11-01T08:00:00.000Z' }),
      makeDream({ id: 'partial-details', createdAt: '2026-11-02T08:00:00.000Z', details: { place: 'Old pier' } }),
      makeDream({ id: 'full-details', createdAt: '2026-11-03T08:00:00.000Z', details: { people: ['Ann'], place: 'Hall', tags: ['Garden'], vividness: 4, lucid: false } }),
      makeDream({ id: 'details-extra', createdAt: '2026-11-04T08:00:00.000Z', details: { vividness: 2, mood_note: 'kept as is' } }),
      deepFreeze({ id: 'phase-1', text: 'Flying over a silver ocean.', mood: 'peaceful', createdAt: '2026-11-16T07:00:00.000Z', card: CARDS.rare }),
    ];
    assert.equal(findCollectionProblem(records), null);
    const raw = JSON.stringify(records);
    const { s, store } = world(raw);
    const state = await store.load();
    assert.equal(state.status, 'ready');
    assert.deepEqual(state.dreams, JSON.parse(raw));
    assert.deepEqual(anyWrites(s), []);
  });

  test('PS31 a change that would store an unsafe collection is refused before any write; state and storage unchanged', ASYNC, async () => {
    const { s, store } = world([OLD, LEGACY]);
    await store.load();
    await assert.rejects(store.updateDream(OLD.id, { text: 'Edited.', details: { vividness: 'very' } }), DreamIntegrityError);
    await assert.rejects(store.addDream(input({ details: { people: [7] } }), now), DreamIntegrityError);
    assert.deepEqual(writes(s), [], 'nothing written');
    assert.deepEqual(stored(s), [OLD, LEGACY]);
    assert.deepEqual(store.getState().dreams, [OLD, LEGACY]);
    const dream = await store.addDream(input({ details: { people: ['Ann'], vividness: 4, lucid: true } }), now);
    assert.deepEqual(stored(s), [dream, OLD, LEGACY], 'legitimate creation with details still works');
    const edited = await store.updateDream(OLD.id, { text: 'Edited legitimately.', details: { place: 'Hall', vividness: 5 } });
    assert.equal(edited.details.vividness, 5, 'legitimate edits still work');
  });

  test('PS32 legitimate writes keep unknown extra fields, the card, rarity, createdAt and the stored date metadata', ASYNC, async () => {
    const odd = makeDream({
      id: 'odd', createdAt: 'not a date', dreamDate: '2023-02-30', card: CARDS.legendary, title: 'Kept title',
      details: { vividness: 2, mood_note: 'kept' }, futureField: { kept: true },
    });
    const { s, store } = world([odd, LEGACY]);
    await store.load();
    await store.updateDream(LEGACY.id, { text: 'Another dream edited.' });
    assert.deepEqual(stored(s)[0], JSON.parse(JSON.stringify(odd)), 'an untouched record is written back exactly as stored');
    const edited = await store.updateDream(odd.id, { text: 'Only the text changed.' });
    const list = stored(s);
    assert.equal(list[0].text, 'Only the text changed.');
    assert.deepEqual(list[0].futureField, { kept: true }, 'unknown extra fields are kept');
    assert.equal(list[0].details.mood_note, 'kept', 'unknown detail fields are kept');
    assert.deepEqual(list[0].card, CARDS.legendary, 'the card and its rarity are kept');
    assert.equal(list[0].createdAt, 'not a date', 'createdAt is never rewritten');
    assert.equal(list[0].dreamDate, '2023-02-30', 'an invalid stored dreamDate is never rewritten by an unrelated edit');
    assert.equal(list[0].title, 'Kept title');
    assert.equal(edited.id, 'odd');
  });

  test('PS33 an Unknown Date record gets a date only when one is explicitly chosen', ASYNC, async () => {
    const unknown = makeDream({ id: 'unknown', createdAt: 'garbled', dreamDate: undefined });
    const { s, store } = world([unknown]);
    await store.load();
    await store.updateDream('unknown', { text: 'Edited without a date.' });
    assert.equal('dreamDate' in stored(s)[0], false, 'an edit without a chosen date adds none');
    await store.updateDream('unknown', { text: 'Edited with a date.', dreamDate: '2026-11-01' });
    assert.equal(stored(s)[0].dreamDate, '2026-11-01', 'the chosen date is stored');
    assert.equal(stored(s)[0].createdAt, 'garbled', 'createdAt is never rewritten');
  });
});
