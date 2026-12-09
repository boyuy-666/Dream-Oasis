// Phase 3.0.4.6: the ordered draft store (src/utils/draftStore.ts createDraftStore) with injected
// storage, and the draft-recovery reconciliation built from the real domain functions.
// Migrates HR-DRAFT-38…51 (docs/historical-regression/check-mapping.tsv); every historical
// assertion message starts with its HR identifier. The archived timer-based fake is replaced
// by tests/helpers/storage.js: interleavings are forced with controllableStorage.hold (an
// operation is known to be in flight once `reached` resolves), never with sleeps.
// Every test uses its own storage and store and ends with no injected failure or hold left over.
// Operations that stay outstanding while a test makes assertions (DS2–DS5) are tracked by
// scenario(): they get a rejection handler at once, and cleanup releases every hold and then waits,
// bounded, until they have all settled, even when an assertion failed first. Other operations are
// awaited where they are started.
// Boundary: these tests exercise the store and cooperating domain functions. They do not prove
// that DreamsContext, the Record screen or useDreamDraft recover safely on a device.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { controllableStorage } = require('../helpers/storage');
const { flush } = require('../helpers/async');
const { CARDS, deepFreeze, makeDream } = require('../fixtures/dreams');
const { createDraftStore } = require('@/utils/draftStore');
const D = require('@/utils/dreamDraft');
const { createDreamRecord, findByDraftId } = require('@/utils/dreamCreate');

const DRAFT_KEY = 'dream-oasis:new-dream-draft:v1';
const BACKUP_KEY = 'dream-oasis:new-dream-draft:unreadable';
const DREAMS_KEY = 'dream-oasis:dreams:v1';
const DREAMS_VALUE = '[{"id":"unrelated"}]';
const NOW = new Date(2026, 10, 18, 9);
const ASYNC = { timeout: 5000 };
const CLEANUP_MS = 2000;
const draft = (text, draftId = 'A', over = {}) => D.toDraft({ ...D.blankFields('quick', NOW), text, ...over }, draftId, NOW);
/** The draft currently stored, parsed, or null. */
const stored = (s) => { const p = D.parseDraft(s.data.get(DRAFT_KEY) ?? null); return p.kind === 'ok' ? p.draft : null; };
const ops = (s) => s.log.map((e) => `${e.op}${e.ok ? '' : ' (failed)'}`);
/** A fresh storage (with an unrelated dream list that must never change) and store. */
function world(initial = {}) {
  const s = controllableStorage({ [DREAMS_KEY]: DREAMS_VALUE, ...initial });
  return { s, store: createDraftStore(s) };
}
/**
 * Per-test tracking of holds and of operations started before they are awaited.
 * - `hold(op)`: holds the next matching storage call (released in cleanup at the latest).
 * - `track(promise)`: attaches a rejection handler at once, so an early failure never becomes an
 *   unhandled rejection, and returns the same promise, so the test still sees its outcome.
 * Cleanup (t.after, also after a failed assertion): release every hold first, then wait until every
 * tracked operation has settled, failing after CLEANUP_MS instead of hanging.
 */
function scenario(t, s) {
  const holds = [];
  const started = [];
  let settled = 0;
  t.after(async () => {
    for (const h of holds) h.release();
    let timer;
    const bound = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`cleanup: ${started.length - settled} of ${started.length} tracked operations did not settle within ${CLEANUP_MS} ms`)), CLEANUP_MS);
    });
    try {
      await Promise.race([Promise.allSettled(started), bound]);
    } catch (error) {
      t.diagnostic(error.message); // shown even when the test already failed for another reason
      throw error;
    } finally {
      clearTimeout(timer);
    }
  });
  return {
    hold(op) {
      const h = s.hold(op);
      holds.push(h);
      return h;
    },
    track(promise) {
      started.push(promise);
      const done = () => { settled += 1; };
      promise.then(done, done); // handles a rejection at once; the test's own await still rejects
      return promise;
    },
  };
}
const assertSettled = (s, id) => {
  assert.equal(s.pending(), 0, `${id} no injected failure or hold left over`);
  assert.equal(s.data.get(DREAMS_KEY), DREAMS_VALUE, `${id} the saved dream list is never touched`);
};

describe('Ordering of saves, discards and cancellation', () => {
  test('DS1 saves queued together coalesce: older ones are superseded, only the newest is written (HR-DRAFT-38)', ASYNC, async () => {
    const { s, store } = world();
    const drafts = [draft('one'), draft('one two'), draft('one two three')];
    const results = await Promise.all(drafts.map((d) => store.save(d)));
    assert.deepEqual(results, ['superseded', 'superseded', 'saved'], 'HR-DRAFT-38 outcomes in request order');
    assert.deepEqual(s.log, [{ op: 'setItem', key: DRAFT_KEY, value: D.serializeDraft(drafts[2]), ok: true }], 'HR-DRAFT-38 one write, the newest draft');
    assertSettled(s, 'HR-DRAFT-38');
  });
  test('DS2 saves queued behind an in-flight write also coalesce (HR-DRAFT-38)', ASYNC, async (t) => {
    const { s, store } = world();
    const { hold, track } = scenario(t, s);
    const h = hold('setItem');
    const first = track(store.save(draft('first')));
    await h.reached; // the first write has started
    const second = track(store.save(draft('second')));
    const third = track(store.save(draft('third')));
    assert.deepEqual(s.log, [], 'HR-DRAFT-38 nothing completed while the first write is held');
    h.release();
    assert.deepEqual(await Promise.all([first, second, third]), ['saved', 'superseded', 'saved'], 'HR-DRAFT-38 the in-flight write completes; the middle one is skipped');
    assert.deepEqual(s.log.map((e) => JSON.parse(e.value).text), ['first', 'third'], 'HR-DRAFT-38 two writes, oldest first');
    assert.equal(stored(s).text, 'third', 'HR-DRAFT-38 the newest draft is stored');
    assertSettled(s, 'HR-DRAFT-38');
  });
  test('DS3 discarding during an in-flight save removes the draft, cancels the queued save and nothing recreates it; a new draft then saves (HR-DRAFT-39, 40)', ASYNC, async (t) => {
    const { s, store } = world();
    const { hold, track } = scenario(t, s);
    const h = hold('setItem');
    const inFlight = track(store.save(draft('first')));
    await h.reached;
    const queued = track(store.save(draft('pending')));
    const discard = track(store.removeIfOwned('A'));
    h.release();
    assert.deepEqual(await Promise.all([inFlight, queued, discard]), ['saved', 'cancelled', 'removed'],
      'HR-DRAFT-39 the in-flight save completes, the queued save is cancelled, the owned draft is removed');
    assert.deepEqual(ops(s), ['setItem', 'getItem', 'removeItem'], 'HR-DRAFT-39 write, then read and remove; no write afterwards');
    await flush();
    assert.equal(s.data.has(DRAFT_KEY), false, 'HR-DRAFT-39 no delayed save recreates the discarded draft');
    assert.equal(await store.save(draft('new form', 'B')), 'saved', 'HR-DRAFT-40 a new draft after the discard saves');
    assert.equal(stored(s).draftId, 'B', 'HR-DRAFT-40 and is stored');
    assertSettled(s, 'HR-DRAFT-39/40');
  });
  test('DS4 cancelPending drops queued saves without touching storage; an in-flight save still completes (HR-DRAFT-47)', ASYNC, async (t) => {
    const queuedOnly = world();
    const p = scenario(t, queuedOnly.s).track(queuedOnly.store.save(draft('typed')));
    queuedOnly.store.cancelPending();
    assert.equal(await p, 'cancelled', 'HR-DRAFT-47 a queued save is cancelled');
    assert.deepEqual(queuedOnly.s.log, [], 'HR-DRAFT-47 no storage call at all (no write, no removal)');
    assertSettled(queuedOnly.s, 'HR-DRAFT-47');

    const { s, store } = world();
    const { hold, track } = scenario(t, s);
    const h = hold('setItem');
    const inFlight = track(store.save(draft('writing')));
    await h.reached;
    const queued = track(store.save(draft('queued')));
    store.cancelPending();
    h.release();
    assert.deepEqual(await Promise.all([inFlight, queued]), ['saved', 'cancelled'], 'HR-DRAFT-47 the in-flight save completes; the queued one is dropped');
    assert.deepEqual(ops(s), ['setItem'], 'HR-DRAFT-47 only the in-flight write, no removal');
    assert.equal(stored(s).text, 'writing', 'HR-DRAFT-47 the in-flight draft is stored');
    assertSettled(s, 'HR-DRAFT-47');
  });
  test('DS5 a newer save requested during an older in-flight write is never overwritten by it (HR-DRAFT-48)', ASYNC, async (t) => {
    const { s, store } = world();
    const { hold, track } = scenario(t, s);
    const h = hold('setItem');
    const older = track(store.save(draft('t', 'A', { moods: ['sad'] })));
    await h.reached;
    const newer = track(store.save(draft('t, edited', 'A', { moods: ['sad', 'loved'], vividness: 4 })));
    const loaded = track(store.load()); // requested while the older write is in flight
    h.release();
    assert.deepEqual(await Promise.all([older, newer]), ['saved', 'saved'], 'HR-DRAFT-48 both writes complete, in request order');
    assert.deepEqual((await loaded).draft.moods, ['sad', 'loved'], 'HR-DRAFT-48 a load requested meanwhile reads after the queued writes (store contract)');
    assert.deepEqual(ops(s), ['setItem', 'setItem', 'getItem'], 'HR-DRAFT-48 both writes, then the read');
    assert.deepEqual(s.log.filter((e) => e.op === 'setItem').map((e) => JSON.parse(e.value).moods), [['sad'], ['sad', 'loved']], 'HR-DRAFT-48 the older write lands first');
    const final = stored(s);
    assert.deepEqual([final.text, final.moods, final.vividness], ['t, edited', ['sad', 'loved'], 4], 'HR-DRAFT-48 the newer text, ordered moods and values remain');
    assertSettled(s, 'HR-DRAFT-48');
  });
});

describe('Ownership and unreadable drafts', () => {
  test('DS6 a draft is removed only by its owner; a missing draft counts as removed (HR-DRAFT-41)', ASYNC, async () => {
    const { s, store } = world();
    await store.save(draft('mine', 'A'));
    const mine = s.data.get(DRAFT_KEY);
    assert.equal(await store.removeIfOwned('Z'), 'kept', 'HR-DRAFT-41 another draftId keeps the draft');
    assert.equal(s.data.get(DRAFT_KEY), mine, 'HR-DRAFT-41 the stored draft is untouched');
    assert.equal(await store.removeIfOwned('A'), 'removed', 'HR-DRAFT-41 the owner removes it');
    assert.equal(s.data.has(DRAFT_KEY), false, 'HR-DRAFT-41 gone');
    assert.equal(await store.removeIfOwned('A'), 'removed', 'HR-DRAFT-41 nothing stored: reported as removed');
    assert.deepEqual(ops(s), ['setItem', 'getItem', 'getItem', 'removeItem', 'getItem'], 'HR-DRAFT-41 only the owner caused a removeItem');
    assertSettled(s, 'HR-DRAFT-41');
  });
  test('DS7 an unreadable draft is never deleted, even with a matching draftId (HR-DRAFT-42)', ASYNC, async () => {
    for (const raw of ['{corrupt', JSON.stringify({ version: 2, draftId: 'A' })]) {
      const { s, store } = world({ [DRAFT_KEY]: raw });
      assert.equal(await store.removeIfOwned('A'), 'kept', `HR-DRAFT-42 ${raw} is kept`);
      assert.equal(s.data.get(DRAFT_KEY), raw, `HR-DRAFT-42 ${raw} is unchanged`);
      assert.ok(!s.log.some((e) => e.op === 'removeItem'), 'HR-DRAFT-42 no removeItem');
      assertSettled(s, 'HR-DRAFT-42');
    }
  });
  test('DS8 a corrupt draft loads as invalid with its exact raw text (HR-DRAFT-43)', ASYNC, async () => {
    const { s, store } = world({ [DRAFT_KEY]: '{corrupt' });
    assert.deepEqual(await store.load(), { kind: 'invalid', raw: '{corrupt', reason: 'not JSON' }, 'HR-DRAFT-43 invalid, not restored');
    assert.equal(s.data.get(DRAFT_KEY), '{corrupt', 'HR-DRAFT-43 loading changes nothing');
    assertSettled(s, 'HR-DRAFT-43');
  });
  test('DS9 an unreadable draft is copied aside before the slot is reused (HR-DRAFT-44)', ASYNC, async () => {
    assert.deepEqual([D.DRAFT_KEY, D.DRAFT_BACKUP_KEY], [DRAFT_KEY, BACKUP_KEY], 'HR-DRAFT-44 the storage keys are unchanged');
    const raw = '{corrupt "draft" with text}';
    const { s, store } = world({ [DRAFT_KEY]: raw });
    const loaded = await store.load();
    await store.backupInvalid(loaded.raw);
    assert.equal(s.data.get(BACKUP_KEY), raw, 'HR-DRAFT-44 the exact raw text is copied to the backup key');
    assert.equal(s.data.get(DRAFT_KEY), raw, 'HR-DRAFT-44 the draft slot itself is not removed or overwritten');
    assertSettled(s, 'HR-DRAFT-44');
    // Backing up over an existing backup is deliberately not asserted (single backup key: Phase 3.1).
  });
});

describe('Storage failures', () => {
  test('DS10 a failed save rejects and changes nothing (HR-DRAFT-45)', ASYNC, async () => {
    const { s, store } = world();
    await store.save(draft('old'));
    const before = s.data.get(DRAFT_KEY);
    s.fail('setItem');
    await assert.rejects(store.save(draft('new')), /injected setItem failure/, 'HR-DRAFT-45 the save rejects instead of reporting success');
    assert.equal(s.data.get(DRAFT_KEY), before, 'HR-DRAFT-45 the previous draft is still stored');
    assert.deepEqual(ops(s), ['setItem', 'setItem (failed)'], 'HR-DRAFT-45 the failed write is the last call');
    assertSettled(s, 'HR-DRAFT-45');
  });
  test('DS11 after a failed save the queue keeps working (HR-DRAFT-46)', ASYNC, async () => {
    const { s, store } = world();
    s.fail('setItem');
    await assert.rejects(store.save(draft('x')), 'HR-DRAFT-46 the first save fails');
    assert.equal(await store.save(draft('retry')), 'saved', 'HR-DRAFT-46 the next save succeeds');
    assert.equal(stored(s).text, 'retry', 'HR-DRAFT-46 and is stored');
    assert.deepEqual(await store.load().then((r) => r.draft.text), 'retry', 'HR-DRAFT-46 and loads');
    assertSettled(s, 'HR-DRAFT-46');
  });
  test('DS12 a failed read is not the same as no draft, and leaves the stored draft alone', ASYNC, async () => {
    const { s, store } = world();
    await store.save(draft('kept'));
    s.fail('getItem');
    await assert.rejects(store.load(), /injected getItem failure/, 'a failed read rejects instead of reporting none');
    s.fail('getItem');
    await assert.rejects(store.removeIfOwned('A'), /injected getItem failure/, 'a removal that cannot read rejects');
    assert.equal(stored(s).text, 'kept', 'the draft is still stored');
    assert.deepEqual(await store.load().then((r) => r.kind), 'ok', 'and loads once reading works again');
    assertSettled(s, 'additional');
  });
});

describe('Reconciliation after an interrupted save', () => {
  test('DS13 a draft left behind by a failed cleanup is recognised as committed, cannot be saved twice and is cleaned up (HR-DRAFT-49, 50, 51)', ASYNC, async (t) => {
    const { s, store } = world();
    const fields = { ...D.blankFields('detailed', NOW), text: 'A heron in the hallway', moods: ['loved', 'eerie'], personDraft: 'Ann', dreamDate: '2026-11-12', dateTouched: true };
    const list = deepFreeze([makeDream({ id: 'older', createdAt: '2026-11-01T07:00:00.000Z', card: CARDS.legendary })]);
    await store.save(D.toDraft(fields, 'draft-1', NOW));
    const random = t.mock.method(Math, 'random', () => 0.5); // after the fixtures; restored automatically

    const first = createDreamRecord(list, D.buildDreamInput(D.commitPending(fields), 'draft-1'), NOW);
    assert.equal(first.created, true, 'HR-DRAFT-49 the dream is committed');
    const committed = JSON.stringify(first.dream);
    s.fail('removeItem');
    await assert.rejects(store.removeIfOwned('draft-1'), /injected removeItem failure/, 'HR-DRAFT-49 the draft cleanup fails and says so');
    const stale = await store.load();
    assert.equal(stale.kind, 'ok', 'HR-DRAFT-49 the stale draft is still readable');
    assert.equal(findByDraftId(first.next, stale.draft.draftId), first.dream, 'HR-DRAFT-49 it is recognised as already committed');

    const retry = createDreamRecord(first.next, D.buildDreamInput(D.commitPending(stale.draft), stale.draft.draftId), new Date(NOW.getTime() + 60000));
    assert.deepEqual([retry.created, retry.dream === first.dream, retry.next === first.next], [false, true, true], 'HR-DRAFT-51 a retried save returns the committed dream and list');
    assert.equal(retry.next.filter((d) => d.draftId === 'draft-1').length, 1, 'HR-DRAFT-51 no duplicate dream');
    assert.equal(random.mock.callCount(), 1, 'HR-DRAFT-51 the rarity was rolled once, never again');
    assert.equal(JSON.stringify(first.dream), committed, 'HR-DRAFT-51 the committed dream (id, card, rarity) is unchanged');
    assert.equal(retry.next[1], list[0], 'HR-DRAFT-51 the existing dream is unchanged');

    assert.equal(await store.removeIfOwned('draft-1'), 'removed', 'HR-DRAFT-50 reconciliation removes the stale draft');
    assert.equal(s.data.has(DRAFT_KEY), false, 'HR-DRAFT-50 the draft slot is empty');
    assertSettled(s, 'HR-DRAFT-49/50/51');
  });
});
