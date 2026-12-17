// Phase 3.1.5: draft recovery and permanent-save reconciliation with the production modules:
// resolveDraftSlot / captureSaveSnapshot / saveDreamFromDraft (src/utils/draftRecovery.ts), the
// ordered draft store (src/utils/draftStore.ts) and the production dream store
// (src/utils/dreamStore.ts), sharing one injected storage. useDreamDraft and the Record screen call
// these helpers (DR21 checks that wiring in the source).
// Boundary: injected storage only (tests/helpers/storage.js). Every injected failure happens before
// any change (failure-before-mutation); real interrupted native writes are not modelled. Nothing
// here renders React or proves the Record screen's behaviour on a device (MR-31, Phase 3.1.7).
const { repo } = require('../helpers/register');
const fs = require('node:fs');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { controllableStorage } = require('../helpers/storage');
const { CARDS, makeDream } = require('../fixtures/dreams');
const D = require('@/utils/dreamDraft');
const { createDraftStore } = require('@/utils/draftStore');
const { createDreamStore, DREAMS_KEY } = require('@/utils/dreamStore');
const { captureSaveSnapshot, resolveDraftSlot, saveDreamFromDraft } = require('@/utils/draftRecovery');

const DRAFT_KEY = 'dream-oasis:new-dream-draft:v1';
const BACKUP_KEY = 'dream-oasis:new-dream-draft:unreadable';
const NOW = new Date(2026, 10, 18, 9);
const ASYNC = { timeout: 5000 };
const OLD = makeDream({ id: 'older', createdAt: '2026-11-01T07:00:00.000Z', card: CARDS.legendary });
const OLD_LIST = JSON.stringify([OLD]);

const form = (over = {}) => ({ ...D.blankFields('quick', NOW), text: 'A heron in the hallway', moods: ['loved'], ...over });
const draftValue = (id, over) => D.serializeDraft(D.toDraft(form(over), id, NOW));
const backups = (s) => [...s.data.keys()].filter((k) => k.startsWith(BACKUP_KEY)).sort();
const storedDraft = (s) => { const p = D.parseDraft(s.data.get(DRAFT_KEY) ?? null); return p.kind === 'ok' ? p.draft : null; };
const storedDreams = (s) => JSON.parse(s.data.get(DREAMS_KEY));

/** Storage with one saved dream, a loaded production dream store and a draft store ("app start"). */
async function start(s) {
  const dreams = createDreamStore(s, { samples: () => [] });
  assert.equal((await dreams.load()).status, 'ready', 'setup: the dream store is ready');
  const drafts = createDraftStore(s);
  const committed = (id) => dreams.isDraftCommitted(id);
  return { dreams, drafts, committed, resolve: () => resolveDraftSlot(drafts, committed, () => NOW) };
}
async function world(initial = {}) {
  const s = controllableStorage({ [DREAMS_KEY]: OLD_LIST, ...initial });
  const app = await start(s);
  s.log.length = 0; // only what happens after start-up
  return { s, ...app };
}
const settled = (s, id) => assert.equal(s.pending(), 0, `${id} no injected failure or hold left over`);

describe('Resolving the draft slot before Record shows a form (Phase 3.1.5)', () => {
  test('DR1 a failed read is not "no draft": nothing is shown or written; Retry restores the original draft', ASYNC, async () => {
    const original = draftValue('A', { personDraft: 'Ann', vividness: 4 });
    const { s, resolve } = await world({ [DRAFT_KEY]: original });
    s.fail('getItem', { key: DRAFT_KEY });
    assert.deepEqual(await resolve(), { kind: 'unavailable', reason: 'read' }, 'the error state, not a blank form');
    assert.ok(!s.log.some((e) => e.op !== 'getItem'), 'nothing written or removed');
    const retry = await resolve();
    assert.equal(retry.kind, 'found', 'Retry offers the draft');
    assert.equal(D.serializeDraft(retry.draft), original, 'exactly as stored');
    assert.equal(s.data.get(DRAFT_KEY), original, 'and storage is unchanged');
    settled(s, 'DR1');
  });
  test('DR2 only a missing key is an empty slot; an empty string, invalid JSON or unsupported version is preserved first', ASYNC, async () => {
    const missing = await world();
    assert.deepEqual(await missing.resolve(), { kind: 'empty', setAside: [] });
    assert.deepEqual(missing.s.log.map((e) => e.op), ['getItem'], 'one read, nothing else');
    for (const raw of ['', '{corrupt', JSON.stringify({ version: 2, draftId: 'A', text: 'future format' })]) {
      const { s, resolve } = await world({ [DRAFT_KEY]: raw });
      assert.deepEqual(await resolve(), { kind: 'empty', setAside: [BACKUP_KEY] }, `${JSON.stringify(raw)}: free only once preserved`);
      assert.equal(s.data.get(BACKUP_KEY), raw, 'the exact raw text is preserved');
      assert.equal(s.data.get(DRAFT_KEY), raw, 'the slot is not cleared or overwritten by the check');
      settled(s, 'DR2');
    }
  });
  test('DR3 a draft whose only problem is its save time is offered, not set aside', ASYNC, async () => {
    const raw = JSON.stringify({ ...JSON.parse(draftValue('A')), updatedAt: '2026-02-30T25:00:00Z' });
    const { s, resolve } = await world({ [DRAFT_KEY]: raw });
    const slot = await resolve();
    assert.equal(slot.kind, 'found');
    assert.equal(slot.draft.text, 'A heron in the hallway');
    assert.equal(D.draftPreview(slot.draft).savedAt, 'Unknown Date');
    assert.deepEqual(backups(s), []);
    settled(s, 'DR3');
  });
  test('DR4 several distinct unreadable drafts over several visits are all preserved; a legacy backup is unchanged; an identical one is reused', ASYNC, async () => {
    const { s, resolve, drafts } = await world({ [BACKUP_KEY]: '{legacy', [DRAFT_KEY]: '{first' });
    assert.deepEqual(await resolve(), { kind: 'empty', setAside: [`${BACKUP_KEY}:2`] });
    assert.equal(await drafts.save(D.toDraft(form(), 'NEW', NOW)), 'saved', 'the preserved slot may be reused by a new form');
    s.data.set(DRAFT_KEY, '{second'); // later, another unreadable draft
    assert.deepEqual(await resolve(), { kind: 'empty', setAside: [`${BACKUP_KEY}:3`] });
    assert.deepEqual(await resolve(), { kind: 'empty', setAside: [`${BACKUP_KEY}:3`] }, 'the same raw draft again reuses its copy');
    assert.deepEqual(backups(s), [BACKUP_KEY, `${BACKUP_KEY}:2`, `${BACKUP_KEY}:3`]);
    assert.deepEqual([BACKUP_KEY, `${BACKUP_KEY}:2`, `${BACKUP_KEY}:3`].map((k) => s.data.get(k)), ['{legacy', '{first', '{second']);
    settled(s, 'DR4');
  });
  test('DR5 a failed backup read or write shows the error state, keeps the unreadable draft and blocks reuse; Retry then succeeds', ASYNC, async () => {
    for (const op of ['getItem', 'setItem']) {
      const { s, resolve, drafts } = await world({ [DRAFT_KEY]: '{unreadable' });
      s.fail(op, { key: BACKUP_KEY });
      assert.deepEqual(await resolve(), { kind: 'unavailable', reason: 'backup' }, op);
      assert.equal(s.data.get(DRAFT_KEY), '{unreadable');
      assert.equal(await drafts.save(D.toDraft(form(), 'NEW', NOW)), 'conflict', 'no form may write over it');
      assert.deepEqual(await resolve(), { kind: 'empty', setAside: [BACKUP_KEY] }, 'Retry');
      assert.equal(s.data.get(BACKUP_KEY), '{unreadable');
      settled(s, `DR5 ${op}`);
    }
  });
  test('DR6 if the slot changes between inspection and backup, it is inspected again (no stale backup)', ASYNC, async () => {
    const { s, resolve } = await world({ [DRAFT_KEY]: '{unreadable' });
    const first = s.hold('getItem', { key: DRAFT_KEY });
    const pending = resolve();
    await first.reached; // the inspection
    first.release();
    const second = s.hold('getItem', { key: DRAFT_KEY }); // the backup's own check of the slot
    await second.reached;
    s.data.set(DRAFT_KEY, draftValue('NEWER', { text: 'A newer dream' })); // the slot changed meanwhile
    second.release();
    const slot = await pending;
    assert.equal(slot.kind, 'found');
    assert.equal(slot.draft.draftId, 'NEWER', 'what the slot holds now');
    assert.deepEqual(backups(s), [], 'nothing backed up from stale data');
    settled(s, 'DR6');
  });
  test('DR7 a stale draft already saved as a dream is never offered; failed cleanup shows the error state and protects the slot', ASYNC, async () => {
    const committedList = JSON.stringify([makeDream({ id: 'saved', createdAt: '2026-11-17T07:00:00.000Z', draftId: 'STALE' }), OLD]);
    const ok = await world({ [DREAMS_KEY]: committedList, [DRAFT_KEY]: draftValue('STALE') });
    assert.deepEqual(await ok.resolve(), { kind: 'empty', setAside: [] }, 'cleaned up, then a blank form');
    assert.equal(ok.s.data.has(DRAFT_KEY), false);
    assert.equal(await ok.drafts.save(D.toDraft(form(), 'STALE', NOW)), 'cancelled', 'and never written again');
    settled(ok.s, 'DR7');

    const { s, resolve, drafts } = await world({ [DREAMS_KEY]: committedList, [DRAFT_KEY]: draftValue('STALE') });
    s.fail('removeItem');
    assert.deepEqual(await resolve(), { kind: 'unavailable', reason: 'cleanup' }, 'not offered, and no blank writable form');
    assert.equal(storedDraft(s).draftId, 'STALE', 'still stored');
    assert.equal(await drafts.save(D.toDraft(form(), 'NEW', NOW)), 'conflict', 'a new draft cannot overwrite it');
    assert.deepEqual(await resolve(), { kind: 'empty', setAside: [] }, 'Retry finishes the cleanup');
    assert.equal(s.data.get(DREAMS_KEY), committedList, 'saved dreams untouched');
    settled(s, 'DR7');
  });
  test('DR8 if a stale draft\'s cleanup is "kept" (the slot now holds another draft), that draft is offered', ASYNC, async () => {
    const committedList = JSON.stringify([makeDream({ id: 'saved', createdAt: '2026-11-17T07:00:00.000Z', draftId: 'STALE' }), OLD]);
    const { s, resolve } = await world({ [DREAMS_KEY]: committedList, [DRAFT_KEY]: draftValue('STALE') });
    const first = s.hold('getItem', { key: DRAFT_KEY });
    const pending = resolve();
    await first.reached;
    first.release();
    const removalRead = s.hold('getItem', { key: DRAFT_KEY });
    await removalRead.reached;
    const other = draftValue('OTHER', { text: 'Someone else wrote this' });
    s.data.set(DRAFT_KEY, other);
    removalRead.release();
    const slot = await pending;
    assert.equal(slot.kind, 'found');
    assert.equal(slot.draft.draftId, 'OTHER');
    assert.equal(s.data.get(DRAFT_KEY), other, 'the other draft is never removed');
    settled(s, 'DR8');
  });
  test('DR9 an empty stored draft is removed before a blank form; if that fails, the error state', ASYNC, async () => {
    const blank = D.serializeDraft(D.toDraft(D.blankFields('detailed', NOW), 'BLANK', NOW));
    const ok = await world({ [DRAFT_KEY]: blank });
    assert.deepEqual(await ok.resolve(), { kind: 'empty', setAside: [] });
    assert.equal(ok.s.data.has(DRAFT_KEY), false);
    const { s, resolve } = await world({ [DRAFT_KEY]: blank });
    s.fail('removeItem');
    assert.deepEqual(await resolve(), { kind: 'unavailable', reason: 'cleanup' });
    assert.equal(s.data.get(DRAFT_KEY), blank);
    settled(s, 'DR9');
  });
  test('DR10 if the saved dreams are not readable, a stored draft is left alone', ASYNC, async () => {
    const s = controllableStorage({ [DREAMS_KEY]: '{broken', [DRAFT_KEY]: draftValue('A') });
    const dreams = createDreamStore(s, { samples: () => [] });
    assert.equal((await dreams.load()).status, 'failed');
    const drafts = createDraftStore(s);
    assert.deepEqual(await resolveDraftSlot(drafts, (id) => dreams.isDraftCommitted(id)), { kind: 'unavailable', reason: 'read' });
    assert.equal(storedDraft(s).draftId, 'A');
    settled(s, 'DR10');
  });
  test('DR11 concurrent checks of the same unreadable draft preserve it once and never overwrite each other', ASYNC, async () => {
    const { s, resolve } = await world({ [DRAFT_KEY]: '{unreadable' });
    const [a, b] = await Promise.all([resolve(), resolve()]);
    assert.deepEqual([a, b], [{ kind: 'empty', setAside: [BACKUP_KEY] }, { kind: 'empty', setAside: [BACKUP_KEY] }]);
    assert.deepEqual(backups(s), [BACKUP_KEY]);
    assert.equal(s.log.filter((e) => e.op === 'setItem').length, 1, 'one backup write');
    settled(s, 'DR11');
  });
});

describe('Permanent save from a draft (Phase 3.1.5)', () => {
  test('DR12 the exact final form, with pending People and Tags, is captured once and confirmed as the draft before the dream is written', ASYNC, async () => {
    const { s, dreams, drafts } = await world({ [DRAFT_KEY]: draftValue('A', { text: 'older words' }) });
    const live = form({ mode: 'quick', people: ['Bo'], personDraft: 'Ann', tags: ['water'], tagDraft: 'heron', vividness: 5 });
    const snap = captureSaveSnapshot(live, 'A', NOW);
    live.text = 'changed after Save was pressed';
    live.people.push('Late');
    assert.deepEqual([snap.fields.people, snap.fields.personDraft, snap.fields.tags, snap.fields.tagDraft], [['Bo', 'Ann'], '', ['water', 'heron'], ''], 'pending input committed');
    assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap.fields) && Object.isFrozen(snap.draft));
    assert.equal(snap.fields.text, 'A heron in the hallway', 'later edits cannot leak in');

    const result = await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap);
    assert.equal(result.kind, 'saved');
    assert.equal(result.cleanup, 'removed');
    const writes = s.log.filter((e) => e.op !== 'getItem').map((e) => `${e.op} ${e.key}`);
    assert.deepEqual(writes, [`setItem ${DRAFT_KEY}`, `setItem ${DREAMS_KEY}`, `removeItem ${DRAFT_KEY}`], 'draft confirmed → dream → draft removed');
    assert.equal(s.log.find((e) => e.op === 'setItem').value, D.serializeDraft(snap.draft), 'the confirmed draft is the snapshot');
    const [dream] = storedDreams(s);
    assert.deepEqual([dream.draftId, dream.text, dream.details.people, dream.details.tags], ['A', 'A heron in the hallway', ['Bo', 'Ann'], ['water', 'heron']]);
    settled(s, 'DR12');
  });
  test('DR13 if the draft cannot be confirmed, no dream is written and the previous draft is kept; a retry then saves once', ASYNC, async () => {
    const previous = draftValue('A', { text: 'older words' });
    const { s, dreams, drafts } = await world({ [DRAFT_KEY]: previous });
    const snap = captureSaveSnapshot(form(), 'A', NOW);
    s.fail('setItem', { key: DRAFT_KEY });
    assert.deepEqual(await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap), { kind: 'draft-not-saved', reason: 'failed' });
    assert.equal(s.data.get(DREAMS_KEY), OLD_LIST, 'no dream written');
    assert.equal(s.data.get(DRAFT_KEY), previous, 'previous draft kept');
    const retry = await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap);
    assert.equal(retry.kind, 'saved');
    assert.equal(storedDreams(s).filter((d) => d.draftId === 'A').length, 1);
    settled(s, 'DR13');
  });
  test('DR14 a different draft in the slot is never overwritten, and no dream is written', ASYNC, async () => {
    const other = draftValue('OTHER', { text: 'Someone else wrote this' });
    const { s, dreams, drafts } = await world({ [DRAFT_KEY]: other });
    let called = false;
    const result = await saveDreamFromDraft({ drafts, addDream: (i) => { called = true; return dreams.addDream(i); } }, captureSaveSnapshot(form(), 'MINE', NOW));
    assert.deepEqual(result, { kind: 'draft-not-saved', reason: 'conflict' });
    assert.equal(called, false, 'the dream store is not asked');
    assert.equal(s.data.get(DRAFT_KEY), other);
    assert.equal(s.data.get(DREAMS_KEY), OLD_LIST);
    settled(s, 'DR14');
  });
  test('DR15 if the dream cannot be written, the confirmed draft and the form stay; a retry creates exactly one dream', ASYNC, async (t) => {
    const { s, dreams, drafts } = await world();
    const random = t.mock.method(Math, 'random', () => 0.5);
    const snap = captureSaveSnapshot(form(), 'A', NOW);
    s.fail('setItem', { key: DREAMS_KEY });
    const failed = await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap);
    assert.equal(failed.kind, 'dream-not-saved');
    assert.equal(s.data.get(DRAFT_KEY), D.serializeDraft(snap.draft), 'the usable draft is stored');
    assert.equal(s.data.get(DREAMS_KEY), OLD_LIST, 'no dream stored');
    assert.equal(snap.fields.text, 'A heron in the hallway', 'the form snapshot is intact');
    const ok = await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap);
    assert.equal(ok.kind, 'saved');
    const rolls = random.mock.callCount();
    const again = await dreams.addDream({ ...snap.input });
    assert.equal(again, ok.dream, 'a further retry returns the stored dream');
    assert.equal(random.mock.callCount(), rolls, 'no new rarity roll');
    assert.deepEqual(storedDreams(s).map((d) => d.id), [ok.dream.id, 'older'], 'one new dream; the older one unchanged');
    settled(s, 'DR15');
  });
  test('DR16 a cleanup failure after the dream is stored is still a successful save; a restart reconciles the stale draft without a duplicate or re-roll', ASYNC, async (t) => {
    const s = controllableStorage({ [DREAMS_KEY]: OLD_LIST });
    const app = await start(s);
    const random = t.mock.method(Math, 'random', () => 0.5);
    const snap = captureSaveSnapshot(form({ personDraft: 'Ann' }), 'A', NOW);
    s.fail('removeItem');
    const result = await saveDreamFromDraft({ drafts: app.drafts, addDream: (i) => app.dreams.addDream(i) }, snap);
    assert.equal(result.kind, 'saved', 'reported saved: the dream is stored');
    assert.equal(result.cleanup, 'failed');
    const stored = JSON.stringify(storedDreams(s)[0]);
    assert.equal(storedDraft(s).draftId, 'A', 'the stale draft remains');
    assert.equal(await app.drafts.save(snap.draft), 'cancelled', 'a delayed save after the commit never writes it again');
    const rolls = random.mock.callCount();

    const restarted = await start(s); // the app restarts: new stores on the same storage
    assert.deepEqual(await restarted.resolve(), { kind: 'empty', setAside: [] }, 'recognised by its draftId and cleaned up');
    assert.equal(s.data.has(DRAFT_KEY), false);
    const retried = await restarted.dreams.addDream({ ...snap.input });
    assert.equal(JSON.stringify(retried), stored, 'a retried save with the same draftId returns the same dream (id, card, rarity)');
    assert.equal(random.mock.callCount(), rolls, 'no rarity re-roll');
    assert.deepEqual(storedDreams(s).map((d) => d.draftId ?? null), ['A', null], 'no duplicate dream');
    settled(s, 'DR16');
  });
  test('DR17 a cleanup that finds a different draft ("kept") keeps it and still reports the dream saved', ASYNC, async () => {
    const { s, dreams, drafts, resolve } = await world();
    const other = draftValue('OTHER', { text: 'Someone else wrote this' });
    const addDream = async (input) => {
      const dream = await dreams.addDream(input);
      s.data.set(DRAFT_KEY, other); // the slot changed before cleanup ran
      return dream;
    };
    const result = await saveDreamFromDraft({ drafts, addDream }, captureSaveSnapshot(form(), 'A', NOW));
    assert.deepEqual([result.kind, result.cleanup], ['saved', 'kept']);
    assert.equal(s.data.get(DRAFT_KEY), other, 'the other draft is untouched');
    const slot = await resolve();
    assert.deepEqual([slot.kind, slot.draft.draftId], ['found', 'OTHER'], 'and offered on the next visit');
    settled(s, 'DR17');
  });
  test('DR18 an older auto-save that overtakes the snapshot does not win: the snapshot is confirmed last, then saved', ASYNC, async () => {
    const { s, dreams, drafts } = await world();
    const stale = D.toDraft(form({ text: 'an older version of the words' }), 'A', NOW);
    const h = s.hold('setItem', { key: DRAFT_KEY });
    const inFlight = drafts.save(stale);
    await h.reached;
    const snap = captureSaveSnapshot(form(), 'A', NOW);
    const saving = saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, snap);
    const late = drafts.save(stale); // e.g. a background save requested after Save
    h.release();
    assert.equal(await inFlight, 'saved', 'the write already in flight completes');
    assert.ok(['saved', 'superseded'].includes(await late), 'the late save is ordered (here it is overtaken by the snapshot retry)');
    const result = await saving;
    assert.equal(result.kind, 'saved');
    const draftWrites = s.log.filter((e) => e.op === 'setItem' && e.key === DRAFT_KEY).map((e) => JSON.parse(e.value).text);
    assert.equal(draftWrites.at(-1), 'A heron in the hallway', 'the snapshot was the last draft written before the dream');
    assert.equal(storedDreams(s)[0].text, 'A heron in the hallway', 'the dream is the snapshot');
    assert.equal(s.data.has(DRAFT_KEY), false, 'and its draft is removed');
    settled(s, 'DR18');
  });
  test('DR19 a draft discarded while a save waits is not resurrected: the snapshot is refused, no dream is written', ASYNC, async () => {
    const { s, dreams, drafts } = await world({ [DRAFT_KEY]: draftValue('A') });
    const h = s.hold('getItem', { key: DRAFT_KEY });
    const blocker = drafts.load(); // keeps the queue busy
    await h.reached;
    const saving = saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, captureSaveSnapshot(form(), 'A', NOW));
    const discard = drafts.removeIfOwned('A');
    h.release();
    await blocker;
    assert.deepEqual(await saving, { kind: 'draft-not-saved', reason: 'cancelled' });
    assert.equal(await discard, 'removed');
    assert.equal(s.data.get(DREAMS_KEY), OLD_LIST);
    assert.equal(s.data.has(DRAFT_KEY), false);
    settled(s, 'DR19');
  });
  test('DR20 a different active draft survives a whole save, cleanup and restart', ASYNC, async () => {
    const { s, dreams, drafts } = await world();
    await saveDreamFromDraft({ drafts, addDream: (i) => dreams.addDream(i) }, captureSaveSnapshot(form(), 'A', NOW));
    const other = draftValue('B', { text: 'A second unfinished dream' });
    assert.equal(await drafts.save(D.parseDraft(other).draft), 'saved', 'a new draft after the save');
    const restarted = await start(s);
    const slot = await restarted.resolve();
    assert.deepEqual([slot.kind, slot.draft.draftId], ['found', 'B']);
    assert.equal(s.data.get(DRAFT_KEY), other);
    settled(s, 'DR20');
  });
});

describe('Wiring (source check, not UI validation)', () => {
  test('DR21 Record and useDreamDraft use these helpers; Save awaits the ordered workflow instead of an unawaited flush', () => {
    const record = fs.readFileSync(repo('src', 'app', '(tabs)', 'record.tsx'), 'utf8');
    const hook = fs.readFileSync(repo('src', 'store', 'useDreamDraft.ts'), 'utf8');
    assert.match(record, /const snapshot = captureSaveSnapshot\(form, draft\.draftId\);/);
    assert.match(record, /await Promise\.all\(\[saveDreamFromDraft\(\{ drafts: draftStore, addDream \}, snapshot\)/);
    assert.doesNotMatch(record, /draft\.flush\(\)\.catch/, 'no unawaited flush before the permanent save');
    assert.match(record, /<DraftUnavailableScreen/, 'the Record-level error state');
    assert.match(hook, /await resolveDraftSlot\(draftStore,/);
    assert.doesNotMatch(hook, /startBlank\(\);\s*\}\s*catch/, 'no blank form after a failure');
  });
});
