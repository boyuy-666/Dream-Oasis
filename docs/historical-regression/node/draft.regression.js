// Loads real TS sources (with the @/ alias) and tests the Edit Dream data logic.
const fs = require('fs'), path = require('path'), Module = require('module');
const root = process.cwd(), ts = require(root + '/node_modules/typescript');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req.startsWith('@/')) {
    const base = path.join(root, 'src', req.slice(2));
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (fs.existsSync(base + ext)) return base + ext;
  }
  return origResolve.call(this, req, parent, ...rest);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, file) => {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  m._compile(out, file);
};
const D = require(root + '/src/utils/dreamDraft.ts');
const { createDraftStore } = require(root + '/src/utils/draftStore.ts');
const { createDreamRecord, newDreamError, DreamValidationError, findByDraftId } = require(root + '/src/utils/dreamCreate.ts');
const { yesterdayKey, todayKey, addDays } = require(root + '/src/utils/dreamDates.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const throws = (fn) => { try { fn(); return false; } catch (e) { return e; } };

// fake storage: per-call delays, injectable failures, write log
function fakeStorage() {
  const data = new Map(); const log = [];
  const s = { data, log, delay: 0, failSet: 0, failRemove: 0, failGet: 0,
    async getItem(k) { await sleep(s.delay); if (s.failGet) { s.failGet--; throw new Error('get'); } return data.has(k) ? data.get(k) : null; },
    async setItem(k, v) { await sleep(s.delay); if (s.failSet) { s.failSet--; throw new Error('set'); } data.set(k, v); log.push(['set', k, v]); },
    async removeItem(k) { await sleep(s.delay); if (s.failRemove) { s.failRemove--; throw new Error('rm'); } data.delete(k); log.push(['rm', k]); } };
  return s;
}

(async () => {
  const now = new Date(2026, 10, 18, 9);
  // ---------- meaningful vs empty ----------
  const blank = D.blankFields('quick', now);
  ok(blank.dreamDate === yesterdayKey(now) && eq(blank.moods, []) && blank.vividness === 3 && !blank.lucid, 'D1 blank form: yesterday, zero moods, defaults');
  ok(!D.isMeaningful(blank, now), 'D2 blank form is not meaningful');
  ok(!D.isMeaningful({ ...blank, mode: 'detailed' }, now), 'D3 switching view alone is not meaningful');
  ok(!D.isMeaningful({ ...blank, text: '   ', title: ' ' }, now), 'D4 whitespace is not meaningful');
  ok(!D.isMeaningful({ ...blank, dateTouched: true }, now), 'D5 explicitly choosing the default date is not meaningful');
  for (const [k, v] of [['text', 'a'], ['title', 't'], ['moods', ['sad']], ['people', ['Ann']], ['personDraft', 'Bo'], ['place', 'Lake'], ['tags', ['Water']], ['customTags', ['Moth']], ['tagDraft', 'Fog'], ['vividness', 5], ['lucid', true]]) {
    ok(D.isMeaningful({ ...blank, [k]: v }, now), `D6 ${k} makes the form meaningful`);
  }
  ok(D.isMeaningful({ ...blank, dateTouched: true, dreamDate: addDays(yesterdayKey(now), -3) }, now), 'D7 a chosen non-default date is meaningful');

  // ---------- serialize / parse ----------
  const full = { ...blank, mode: 'quick', text: 'A heron in the hallway', title: 'Heron', moods: ['loved', 'eerie'], dreamDate: '2026-11-12', dateTouched: true,
    people: ['Ann'], personDraft: 'Bob, Ce', place: 'Old school', tags: ['Water', 'Moth'], customTags: ['Moth'], tagDraft: 'Fog', vividness: 5, lucid: true };
  const draft = D.toDraft(full, 'draft-1', now);
  const back = D.parseDraft(D.serializeDraft(draft));
  ok(back.kind === 'ok' && eq(D.pickFields(back.draft), D.pickFields(full)) && back.draft.draftId === 'draft-1', 'P1 full Detailed state (incl. unconfirmed People/Tags) round-trips while in Quick view');
  ok(back.kind === 'ok' && eq(back.draft.moods, ['loved', 'eerie']), 'P2 mood order preserved');
  const zero = D.parseDraft(D.serializeDraft(D.toDraft({ ...blank, text: 'ab' }, 'd0', now)));
  ok(zero.kind === 'ok' && eq(zero.draft.moods, []) && zero.draft.text === 'ab', 'P3 zero moods and incomplete text are valid in a draft');
  ok(D.parseDraft(null).kind === 'none' && D.parseDraft(undefined).kind === 'none', 'P4 missing key -> none');
  const bads = ['{', '[]', '"x"', JSON.stringify({ ...draft, version: 2 }), JSON.stringify({ ...draft, draftId: '' }), JSON.stringify({ ...draft, moods: ['a', 'b', 'c', 'd'] }),
    JSON.stringify({ ...draft, moods: ['sad', 'sad'] }), JSON.stringify({ ...draft, moods: ['happy'] }), JSON.stringify({ ...draft, dreamDate: '2026-02-30' }),
    JSON.stringify({ ...draft, mode: 'voice' }), JSON.stringify({ ...draft, people: 'Ann' }), JSON.stringify({ ...draft, vividness: 9 }), JSON.stringify({ ...draft, updatedAt: 'x' })];
  ok(bads.every((r) => { const p = D.parseDraft(r); return p.kind === 'invalid' && p.raw === r; }), 'P5 corrupt / unsupported drafts are invalid and keep their raw text');
  const legacy = { version: 1, draftId: 'old', updatedAt: now.toISOString(), mode: 'detailed', text: 'Only core fields', title: '', moods: ['curious'], dreamDate: '2026-11-10' };
  const lp = D.parseDraft(JSON.stringify(legacy));
  ok(lp.kind === 'ok' && eq(lp.draft.people, []) && lp.draft.vividness === 3 && lp.draft.lucid === false && lp.draft.dateTouched === false, 'P6 draft missing optional detail fields loads with defaults');
  const pv = D.draftPreview({ ...draft, title: '' });
  ok(pv.heading === 'A heron in the hallway' && !pv.isTitle && pv.modeLabel === 'Quick record' && /·/.test(pv.savedAt), 'P7 preview falls back to an excerpt');
  ok(D.draftPreview(draft).heading === 'Heron' && D.draftPreview({ ...draft, title: '', text: 'x'.repeat(200) }).heading.length <= 91, 'P8 preview uses title; long text truncated');

  // ---------- final dream input ----------
  const committed = D.commitPending(full);
  ok(eq(committed.people, ['Ann', 'Bob', 'Ce']) && eq(committed.tags, ['Water', 'Moth', 'Fog']) && committed.personDraft === '' && committed.tagDraft === '', 'F1 pending People/Tags committed on save');
  const inQuick = D.buildDreamInput(committed, 'draft-1');
  ok(inQuick.details && eq(inQuick.details.people, ['Ann', 'Bob', 'Ce']) && inQuick.details.place === 'Old school' && inQuick.details.vividness === 5 && inQuick.details.lucid === true, 'F2 detailed values kept when saving from the Quick view');
  ok(D.buildDreamInput({ ...blank, text: 'quick only', moods: ['sad'] }, 'q').details === undefined, 'F3 Quick-only entry stores no details');
  ok(eq(D.buildDreamInput({ ...blank, mode: 'detailed', text: 'x y z', moods: ['sad'] }, 'q').details, { vividness: 3, lucid: false }), 'F4 Detailed entry keeps previous shape');
  ok(newDreamError({ text: 'abc', moods: [] }, now) !== null && newDreamError({ text: 'ab', moods: ['sad'] }, now) !== null, 'F5 permanent save needs text and 1+ mood');
  ok(newDreamError({ text: 'abc', moods: ['sad', 'loved', 'guilty'] }, now) === null && newDreamError({ text: 'abc', moods: ['sad', 'loved', 'guilty', 'eerie'] }, now) !== null, 'F6 1-3 moods allowed, 4 refused');
  ok(newDreamError({ text: 'abc', moods: ['sad'], dreamDate: addDays(todayKey(now), 1) }, now) !== null && newDreamError({ text: 'abc', moods: ['sad'], dreamDate: 'nope' }, now) !== null, 'F7 future / invalid dreamDate refused');

  // ---------- idempotent creation ----------
  const list0 = [{ id: '1', text: 'old', mood: 'sad', createdAt: now.toISOString(), card: { title: 'Old', rarity: 'epic', element: 'Air', glyph: '', symbols: [], interpretation: 'i' } }];
  const r1 = createDreamRecord(list0, inQuick, now);
  ok(r1.created && r1.next.length === 2 && r1.next[1] === list0[0] && r1.dream.draftId === 'draft-1' && r1.dream.mood === 'loved', 'C1 creates one dream tagged with its draftId; others untouched');
  const r2 = createDreamRecord(r1.next, inQuick, new Date(now.getTime() + 5000));
  ok(!r2.created && r2.next === r1.next && r2.dream === r1.dream, 'C2 retry with same draftId returns the committed dream (no duplicate, no re-roll)');
  ok(findByDraftId(r1.next, 'draft-1') === r1.dream && !findByDraftId(r1.next, 'other'), 'C3 committed draft is detectable');
  ok(throws(() => createDreamRecord(list0, { text: 'abc', moods: [] }, now)) instanceof DreamValidationError, 'C4 invalid input throws DreamValidationError before anything is built');
  const clash = createDreamRecord([{ ...list0[0], id: `${now.getTime()}` }], { text: 'abc', moods: ['sad'] }, now);
  ok(clash.dream.id !== `${now.getTime()}`, 'C5 never reuses an existing id');

  // ---------- store ordering ----------
  const mk = (text, id = 'A') => D.toDraft({ ...blank, text }, id, now);
  const read = (st) => { const p = D.parseDraft(st.data.get(D.DRAFT_KEY) ?? null); return p.kind === 'ok' ? p.draft : null; };
  let st = fakeStorage(); st.delay = 5; let store = createDraftStore(st);
  const a = store.save(mk('one')), b = store.save(mk('one two')), c = store.save(mk('one two three'));
  const res = await Promise.all([a, b, c]);
  ok(eq(res, ['superseded', 'superseded', 'saved']) && read(st).text === 'one two three' && st.log.length === 1, 'S1 older queued writes skipped; newest wins');

  st = fakeStorage(); st.delay = 10; store = createDraftStore(st);
  const p1 = store.save(mk('first'));               // starts executing
  await sleep(2);
  const p2 = store.save(mk('pending'));              // queued
  const rm = store.removeIfOwned('A');               // discard
  const r = await Promise.all([p1, p2, rm]);
  ok(r[1] === 'cancelled' && r[2] === 'removed' && !st.data.has(D.DRAFT_KEY), 'S2 discard after pending writes: in-flight write removed, queued write cancelled, nothing recreated');
  await store.save(mk('new form', 'B'));
  ok(read(st).draftId === 'B', 'S3 a new draft after discard saves normally');

  st = fakeStorage(); store = createDraftStore(st);
  await store.save(mk('mine', 'A'));
  ok(await store.removeIfOwned('Z') === 'kept' && read(st).draftId === 'A', 'S4 finalize/discard never removes a different draft');
  st.data.set(D.DRAFT_KEY, '{corrupt');
  ok(await store.removeIfOwned('A') === 'kept' && st.data.get(D.DRAFT_KEY) === '{corrupt', 'S5 unreadable draft is never deleted');
  const lr = await store.load();
  ok(lr.kind === 'invalid', 'S6 corrupt draft loads as invalid (not restored)');
  await store.backupInvalid(lr.raw);
  ok(st.data.get(D.DRAFT_BACKUP_KEY) === '{corrupt' && st.data.get(D.DRAFT_KEY) === '{corrupt', 'S7 corrupt draft copied aside before the slot is reused');

  st = fakeStorage(); store = createDraftStore(st);
  st.failSet = 1;
  let failed = false; await store.save(mk('x')).catch(() => { failed = true; });
  ok(failed && !st.data.has(D.DRAFT_KEY), 'S8 failed draft write rejects (caller can show "Couldn\'t save draft")');
  ok(await store.save(mk('retry')) === 'saved' && read(st).text === 'retry', 'S9 next write after a failure still works (chain not poisoned)');

  st = fakeStorage(); st.delay = 5; store = createDraftStore(st);
  const before = store.save(mk('typed'));
  store.cancelPending();                             // e.g. permanent save finalized
  ok(await before === 'cancelled' && !st.data.has(D.DRAFT_KEY), 'S10 cancelPending drops a queued auto-save');

  // simulated background flush racing a debounce: the later call has the newer selection
  st = fakeStorage(); st.delay = 8; store = createDraftStore(st);
  const debounced = store.save(D.toDraft({ ...blank, text: 't', moods: ['sad'] }, 'A', now));
  const flush = store.save(D.toDraft({ ...blank, text: 't', moods: ['sad', 'loved'] }, 'A', now));
  await Promise.all([debounced, flush]);
  ok(eq(read(st).moods, ['sad', 'loved']), 'S11 background flush with the newer selection is not overwritten by an older write');

  // interrupted cleanup: dream committed, removal failed -> reconciliation by draftId
  st = fakeStorage(); store = createDraftStore(st);
  await store.save(D.toDraft(full, 'draft-1', now));
  st.failRemove = 1;
  let rmFailed = false; await store.removeIfOwned('draft-1').catch(() => { rmFailed = true; });
  const stale = await store.load();
  const committedAlready = stale.kind === 'ok' && !!findByDraftId(r1.next, stale.draft.draftId);
  ok(rmFailed && committedAlready, 'S12 failed cleanup leaves a draft that is recognised as already committed');
  ok(await store.removeIfOwned('draft-1') === 'removed' && !st.data.has(D.DRAFT_KEY), 'S13 reconciliation removes the stale committed draft');
  ok(!createDreamRecord(r1.next, D.buildDreamInput(D.commitPending(stale.draft), 'draft-1'), now).created, 'S14 even a retried save of the stale draft cannot duplicate');

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
