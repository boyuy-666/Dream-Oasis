// Milestone 3.1: dismissal contract and native lifecycle regressions (LC).
// Every wait is bounded and every slow native step is a gate the test opens — no fixed sleeps.
require('../helpers/register');
const { describe, test, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { ModelManager } = require('@/voice/models/modelManager');
const { ModelSetup } = require('@/voice/flow/modelSetup');
const { VoiceFlow, voiceTeardownSettled } = require('@/voice/flow/voiceFlow');
const { bindVoiceSheet, VoiceSheetController } = require('@/voice/flow/sheetBinding');
const { RecordingSession, whenMicrophoneFree, isMicrophoneBusy } = require('@/voice/audio/recordingSession');
const { RecordingStore } = require('@/voice/audio/recordingFiles');
const { addDictationToForm } = require('@/voice/transcript');
const { blankFields, fieldsKey, toDraft, parseDraft, DRAFT_KEY } = require('@/utils/dreamDraft');
const { createDraftStore } = require('@/utils/draftStore');
const { fakeModelFs, fakeRecordingFs, fakeDriver, fakeEngine, whisperLikeEngine } = require('../helpers/fakes');
const { flush, waitFor, gate } = require('../helpers/async');
const { memoryStorage } = require('../helpers/storage');

/** Everything a test created, so a failing test cannot leave the microphone or engine busy for the next one. */
const created = { flows: [], drivers: [] };
afterEach(async () => {
  for (const d of created.drivers.splice(0)) { if (typeof d.resolveStart === 'function') d.resolveStart(); }
  for (const f of created.flows.splice(0)) { f.discard(); await f.dispose().catch(() => {}); }
  await voiceTeardownSettled(3000);
  await waitFor(() => !isMicrophoneBusy(), 'test cleanup: microphone released', 3000).catch(() => {});
});

async function world(o = {}) {
  const modelFs = fakeModelFs();
  const manager = new ModelManager(modelFs);
  await manager.download('small-q5_1').promise;
  const setup = new ModelSetup(manager, 'small-q5_1');
  const engine = o.engine ?? fakeEngine();
  const recFs = fakeRecordingFs();
  const store = new RecordingStore(recFs);
  const driver = fakeDriver(o.driver);
  const storage = memoryStorage();
  created.drivers.push(driver);
  const make = () => {
    const f = new VoiceFlow({
      setup, manager, engine, store, storage, whenMicrophoneFree, modelId: 'small-q5_1',
      cleanupWaitMs: o.cleanupWaitMs ?? 2000, microphoneWaitMs: o.microphoneWaitMs ?? 2000,
      createSession: () => new RecordingSession(driver, { stallMs: 60000, firstChunkMs: 60000 }),
    });
    created.flows.push(f);
    return f;
  };
  const flow = make();
  return { modelFs, manager, setup, engine, recFs, store, driver, storage, flow, make };
}
const view = (flow) => flow.snapshot().view;
const until = async (flow, step, what = step) => {
  await waitFor(() => view(flow).step === step, `${what} (now ${JSON.stringify(view(flow)).slice(0, 140)})`);
  return view(flow);
};
const live = (flow) => waitFor(() => view(flow).step === 'recording' && view(flow).rec.state === 'recording', 'the microphone to record');
async function speak(w, flow = w.flow, ms = 1500) {
  await live(flow);
  for (let t = 0; t < ms; t += 100) w.driver.emit(100, 0.3);
  flow.finishRecording();
}
async function settleAll() {
  assert.equal(await voiceTeardownSettled(3000), true, 'all native teardown settled');
  await waitFor(() => !isMicrophoneBusy(), 'the microphone lock to be released');
}

/** A Record-screen stand-in: the form, whether the sheet is open, and the handlers the sheet gets. */
function owner(initialText = 'I was by a lake.') {
  const o = {
    form: { ...blankFields('quick', new Date('2026-12-01T08:00:00')), text: initialText, title: 'Lake', moods: ['peaceful'] },
    open: true, closes: 0, adds: [], events: [],
    handlers: {
      onAddToDream(text) { o.events.push('add'); o.adds.push(text); o.form = addDictationToForm(o.form, text); },
      onClose() { o.events.push('close'); o.closes++; o.open = false; },
    },
  };
  return o;
}

describe('P1: dismissal contract (Cancel no longer leaves a blank modal)', () => {
  test('LC1 Cancel while recording dismisses the sheet immediately, once; dream text untouched; mic released after', async () => {
    const w = await world();
    const o = owner();
    const before = fieldsKey(o.form);
    const controller = new VoiceSheetController(() => w.flow);
    const unmount = controller.mount(() => o.handlers, () => {});
    await live(w.flow);
    w.driver.emit(800);
    controller.run((f) => f.cancelRecording());
    assert.equal(o.open, false, 'dismissed synchronously, before native cleanup');
    assert.equal(o.closes, 1);
    assert.deepEqual(o.adds, []);
    assert.equal(fieldsKey(o.form), before);
    controller.run((f) => f.cancelRecording()); // repeated cancel / ✕ / back
    controller.run((f) => f.discard());
    assert.equal(o.closes, 1, 'idempotent');
    unmount(); // the owner unmounts the sheet → dispose
    await settleAll();
    assert.equal(w.driver.live, 0);
  });
  test('LC2 every exit path ends in exactly one dismissal (✕ during setup, review Discard, Maybe later)', async () => {
    for (const exit of ['setup', 'review', 'transcribing']) {
      const w = await world();
      if (exit === 'setup') w.modelFs.files.delete('ggml-small-q5_1.bin');
      const o = owner();
      const controller = new VoiceSheetController(() => w.flow);
      const unmount = controller.mount(() => o.handlers, () => {});
      if (exit === 'setup') await until(w.flow, 'setup');
      if (exit === 'review') { await speak(w); await until(w.flow, 'review'); }
      if (exit === 'transcribing') { w.engine.hold = true; await speak(w); await waitFor(() => w.engine.pending.length > 0, 'a native job'); }
      controller.run((f) => f.discard());
      assert.equal(o.closes, 1, exit);
      assert.equal(o.adds.length, 0, exit);
      unmount();
      if (exit === 'transcribing') { w.engine.hold = false; for (const finish of w.engine.pending) finish(false); }
      await settleAll();
    }
  });
  test('LC3 Add to dream delivers the text before dismissing, exactly once, even with repeated taps', async () => {
    const w = await world();
    const o = owner('I was by a lake.');
    const controller = new VoiceSheetController(() => w.flow);
    const unmount = controller.mount(() => o.handlers, () => {});
    await speak(w);
    await until(w.flow, 'review');
    controller.run((f) => f.setReviewText('  Then a library under the water.  '));
    for (let i = 0; i < 4; i++) controller.run((f) => f.confirm());
    assert.deepEqual(o.events, ['add', 'close']);
    assert.equal(o.form.text, 'I was by a lake.\n\nThen a library under the water.');
    assert.equal(o.form.title, 'Lake');
    assert.deepEqual(o.form.moods, ['peaceful']);
    unmount();
    await settleAll();
  });
  test('LC4 bindVoiceSheet on an already-closed flow dismisses at once; unbinding stops further calls', async () => {
    const w = await world();
    const o = owner();
    w.flow.discard();
    const unbind = bindVoiceSheet(w.flow, () => o.handlers);
    assert.equal(o.closes, 1);
    unbind();
    await w.flow.dispose();
    await settleAll();
  });
});

describe('P1: native startup and teardown', () => {
  test('LC5 closing while the microphone start is still pending: dismissed at once; lock held until native start settles', async () => {
    const w = await world({ driver: { startPending: true } });
    const o = owner();
    const controller = new VoiceSheetController(() => w.flow);
    const unmount = controller.mount(() => o.handlers, () => {});
    await waitFor(() => typeof w.driver.resolveStart === 'function', 'a pending native start');
    controller.run((f) => f.discard());
    assert.equal(o.closes, 1);
    unmount();
    await flush(10);
    assert.equal(isMicrophoneBusy(), true, 'never released while native recording may be active');
    // Reopening now must not start a second microphone.
    const again = w.make();
    const opening = again.open();
    await flush(10);
    assert.equal(w.driver.starts, 1);
    w.driver.resolveStart(); // the old (stale) native start settles → its handle is stopped, lock released
    await waitFor(() => w.driver.starts === 2, 'the reopened sheet to start the microphone');
    w.driver.resolveStart(); // the reopened sheet's own (pending) native start
    await opening;
    await until(again, 'recording', 'the reopened sheet to record once the old start settled');
    assert.equal(w.driver.starts, 2);
    again.discard();
    await again.dispose();
    await settleAll();
    assert.equal(w.driver.live, 0);
  });
  test('LC6 native teardown exceeding the wait: busy (Retry / Close) — no recording, no inference; Retry works once it settles', async () => {
    const w = await world({ cleanupWaitMs: 30 });
    await w.flow.open();
    await speak(w);
    await until(w.flow, 'review');
    const slow = gate(); // from now on, releasing the model hangs natively
    const release = w.engine.release;
    w.engine.release = async () => { await slow.promise; return release(); };
    w.flow.discard();
    const closing = w.flow.dispose(); // model release is stuck natively
    const next = w.make();
    await next.open();
    assert.deepEqual(view(next), { step: 'busy', reason: 'cleanup' });
    assert.equal(w.driver.starts, 1, 'no microphone while cleanup is unresolved');
    await next.retryBusy();
    assert.deepEqual(view(next), { step: 'busy', reason: 'cleanup' }, 'still bounded, still busy');
    slow.open();
    await closing;
    await next.retryBusy();
    await until(next, 'recording', 'recording after cleanup finished');
    assert.ok(!w.engine.log.includes('OVERLAP'));
    next.discard();
    await next.dispose();
    await settleAll();
  });
  test('LC7 microphone still held by another session → busy(microphone), never a second capture', async () => {
    const w = await world({ microphoneWaitMs: 30 });
    const other = new RecordingSession(fakeDriver(), { stallMs: 60000, firstChunkMs: 60000 });
    await other.start();
    await w.flow.open();
    assert.deepEqual(view(w.flow), { step: 'busy', reason: 'microphone' });
    assert.equal(w.driver.starts, 0);
    await other.cancel();
    await w.flow.retryBusy();
    await until(w.flow, 'recording');
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
});

describe('P1: cancel transcription, retry and record again', () => {
  test('LC8 cancel then Retry with whisper.rn abort semantics: the retry job is never hit by the old abort', async () => {
    const engine = whisperLikeEngine();
    const w = await world({ engine });
    await w.flow.open();
    await speak(w);
    await waitFor(() => engine.active !== null, 'job 1');
    engine.abortGate = gate(); // the abort waits for a pool thread
    const cancelling = w.flow.cancelTranscription();
    assert.equal(view(w.flow).step, 'transcription-error');
    engine.active.finish(false); // job 1 ends on its own before the abort ran
    w.flow.retry();
    await flush(10);
    assert.equal(engine.jobs, 1, 'retry waits for the pending abort');
    engine.abortGate.open();
    await cancelling;
    await waitFor(() => engine.active !== null, 'job 2');
    engine.active.finish(false);
    const r = await until(w.flow, 'review', 'the retried transcript');
    assert.equal(r.text, 'A quiet garden. #2');
    assert.ok(!engine.log.includes('abort-hits-job2'));
    assert.equal(w.driver.starts, 1, 'the original recording was reused');
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
  test('LC9 cancel then Record again: the microphone waits for the native job and WAV cleanup; the old recording is kept until replaced', async () => {
    const engine = whisperLikeEngine();
    const w = await world({ engine });
    await w.flow.open();
    await speak(w, w.flow, 1500);
    await waitFor(() => engine.active !== null, 'job 1');
    engine.abortGate = gate(); // the native abort waits for a pool thread
    const cancelling = w.flow.cancelTranscription();
    assert.equal(view(w.flow).step, 'transcription-error');
    const recordAgain = w.flow.recordAgain();
    await flush(10);
    assert.equal(w.driver.starts, 1, 'no new microphone while the old native job is unresolved');
    assert.equal(w.recFs.files.size, 1, 'the WAV is still protected while native code may read it');
    assert.equal(w.flow.snapshot().recordingMs, 1500, 'previous recording kept until replaced');
    engine.abortGate.open(); // the abort runs: job 1 ends aborted
    await cancelling;
    await recordAgain;
    await live(w.flow);
    assert.equal(w.recFs.files.size, 0, 'the old WAV was released before recording again');
    assert.equal(w.driver.starts, 2);
    for (let t = 0; t < 2500; t += 100) w.driver.emit(100);
    w.flow.finishRecording();
    await waitFor(() => engine.active !== null, 'job 2 for the new recording');
    engine.active.finish(false);
    const r = await until(w.flow, 'review');
    assert.equal(r.text, 'A quiet garden. #2');
    assert.equal(w.flow.snapshot().recordingMs, 2500, 'replaced by the new recording');
    assert.ok(!engine.log.includes('OVERLAP'));
    assert.ok(!engine.log.includes('abort-hits-job2'));
  });
  test('LC10 a new recording that fails keeps the previous recording available for transcription', async () => {
    const w = await world({ driver: {} });
    await w.flow.open();
    await speak(w);
    await until(w.flow, 'review');
    w.driver.permission = 'blocked'; // e.g. microphone switched off in Settings meanwhile
    await w.flow.recordAgain();
    await until(w.flow, 'mic-error');
    assert.equal(w.flow.snapshot().recordingMs, 1500);
    w.flow.transcribeKeptRecording();
    await until(w.flow, 'review');
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
});

describe('P1: background and foreground', () => {
  test('LC11 background during microphone startup: never stuck on "Starting"; no capture resumes on its own', async () => {
    const w = await world({ driver: { startPending: true } });
    const opening = w.flow.open();
    await waitFor(() => typeof w.driver.resolveStart === 'function', 'a pending native start');
    w.flow.handleAppState('background');
    await until(w.flow, 'interrupted');
    w.driver.resolveStart();
    await opening;
    await waitFor(() => w.driver.live === 0, 'the late native start to be stopped');
    w.flow.handleAppState('active');
    await flush(10);
    assert.equal(view(w.flow).step, 'interrupted');
    assert.equal(w.driver.starts, 1, 'returning to the app did not start the microphone');
    w.driver.resolveStart = null;
    const starting = w.flow.startRecording(); // only the user's tap starts the microphone again
    await waitFor(() => typeof w.driver.resolveStart === 'function', 'a new start requested by the user');
    w.driver.resolveStart();
    await starting;
    await live(w.flow);
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
  test('LC12 background during active recording: audio kept, nothing native in the background, transcribed on return', async () => {
    const w = await world();
    await w.flow.open();
    await live(w.flow);
    for (let i = 0; i < 12; i++) w.driver.emit(100);
    w.flow.handleAppState('inactive');
    w.flow.handleAppState('background');
    await waitFor(() => view(w.flow).step === 'transcribing', 'the stopped recording to wait for transcription');
    await flush(10);
    assert.deepEqual(view(w.flow), { step: 'transcribing', phase: 'paused' });
    assert.ok(!w.engine.log.some((l) => l.startsWith('load') || l.startsWith('transcribe')));
    assert.equal(w.driver.live, 0, 'microphone released in the background');
    w.flow.handleAppState('active');
    await until(w.flow, 'review');
    assert.equal(w.driver.starts, 1);
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
  test('LC13 background during model loading: no inference starts in the background; resumes once on return', async () => {
    const w = await world();
    await w.engine.release(); // force a load
    w.engine.loaded = null;
    w.engine.loadGate = gate();
    await w.flow.open();
    await speak(w);
    await waitFor(() => w.engine.log.some((l) => l.startsWith('load')), 'the model load to start');
    w.flow.handleAppState('background');
    w.engine.loadGate.open();
    await flush(20);
    assert.deepEqual(view(w.flow), { step: 'transcribing', phase: 'paused' });
    assert.ok(!w.engine.log.some((l) => l.startsWith('transcribe')), 'no inference in the background');
    w.flow.handleAppState('active');
    await until(w.flow, 'review');
    assert.equal(w.engine.log.filter((l) => l.startsWith('transcribe')).length, 1);
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
  test('LC14 background error during inference (e.g. GPU work refused): paused, model reset, transcribed on return', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await waitFor(() => w.engine.pending.length === 1, 'job 1');
    w.flow.handleAppState('background');
    w.engine.failTranscribe = new Error('Metal command buffer error');
    // The fake's abort settles the job; make the native job report an error instead of an abort.
    w.engine.pending[0](false);
    await flush(20);
    assert.deepEqual(view(w.flow), { step: 'transcribing', phase: 'paused' });
    w.engine.failTranscribe = null;
    w.engine.hold = false;
    w.flow.handleAppState('active');
    await until(w.flow, 'review', 'a transcript after returning');
    assert.ok(!w.engine.log.includes('OVERLAP'));
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
  test('LC15 rapid background/foreground with whisper.rn abort semantics: one result, no job hit by a stale abort', async () => {
    const engine = whisperLikeEngine();
    const w = await world({ engine });
    await w.flow.open();
    await speak(w);
    await waitFor(() => engine.active !== null, 'job 1');
    engine.abortGate = gate();
    const reviews = [];
    w.flow.subscribe((s) => { if (s.view.step === 'review') reviews.push(s.view.text); });
    for (let i = 0; i < 6; i++) {
      w.flow.handleAppState('background');
      w.flow.handleAppState('active');
    }
    if (engine.active) engine.active.finish(false);
    engine.abortGate.open();
    await waitFor(() => engine.active !== null || view(w.flow).step === 'review', 'the resumed job');
    if (engine.active) engine.active.finish(false);
    await until(w.flow, 'review');
    await flush(20);
    assert.equal(reviews.length, 1, 'exactly one result');
    assert.ok(!engine.log.includes('OVERLAP'));
    assert.ok(!engine.log.some((l) => /abort-hits-job[2-9]/.test(l)), 'no newer job was aborted by an old abort');
    w.flow.discard();
    await w.flow.dispose();
    await settleAll();
  });
});

describe('dream and draft preservation', () => {
  test('LC16 cancel, dismissal, failed transcription and repeated confirmation leave the draft as expected', async () => {
    const storage = memoryStorage();
    const drafts = createDraftStore(storage);
    const scenarios = [
      ['cancel recording', async (w, c) => { await live(w.flow); c.run((f) => f.cancelRecording()); }],
      ['close during transcription', async (w, c) => { w.engine.hold = true; await speak(w); await waitFor(() => w.engine.pending.length > 0, 'job'); c.run((f) => f.discard()); w.engine.hold = false; w.engine.pending[0](false); }],
      ['failed transcription then close', async (w, c) => { w.engine.failTranscribe = new Error('boom'); await speak(w); await until(w.flow, 'transcription-error'); c.run((f) => f.discard()); }],
    ];
    for (const [name, run] of scenarios) {
      const w = await world();
      const o = owner('Keep exactly this.\n');
      await drafts.save(toDraft(o.form, 'draft-1'));
      const savedBefore = storage.map.get(DRAFT_KEY);
      const c = new VoiceSheetController(() => w.flow);
      const unmount = c.mount(() => o.handlers, () => {});
      await run(w, c);
      unmount();
      await settleAll();
      assert.equal(o.form.text, 'Keep exactly this.\n', name);
      assert.equal(o.adds.length, 0, name);
      assert.equal(o.closes, 1, name);
      assert.equal(storage.map.get(DRAFT_KEY), savedBefore, `${name}: stored draft untouched`);
    }
    // Repeated confirmation: appended once and saved by the existing draft store.
    const w = await world();
    const o = owner('Keep exactly this.\n');
    const c = new VoiceSheetController(() => w.flow);
    const unmount = c.mount(() => o.handlers, () => {});
    await speak(w);
    await until(w.flow, 'review');
    c.run((f) => f.confirm());
    c.run((f) => f.confirm());
    assert.equal(o.form.text, 'Keep exactly this.\n\nI was walking through a quiet garden.');
    await drafts.save(toDraft(o.form, 'draft-1'));
    assert.equal(parseDraft(storage.map.get(DRAFT_KEY)).draft.text, 'Keep exactly this.\n\nI was walking through a quiet garden.');
    unmount();
    await settleAll();
  });
});

describe('Milestone 3.2: remaining lifecycle issues', () => {
  test('LC17 (A) backgrounded while waiting for the microphone: capture never starts; no automatic restart on return', async () => {
    const w = await world({ microphoneWaitMs: 2000 });
    const other = new RecordingSession(fakeDriver(), { stallMs: 60000, firstChunkMs: 60000 });
    await other.start(); // another session still holds the microphone
    const opening = w.flow.open();
    await waitFor(() => view(w.flow).step === 'starting' && isMicrophoneBusy(), 'the flow to wait for the microphone');
    await flush(5);
    w.flow.handleAppState('background');
    await other.cancel(); // the microphone becomes free while the app is in the background
    await opening;
    assert.deepEqual(view(w.flow), { step: 'interrupted' });
    assert.equal(w.driver.starts, 0, 'no capture in the background');
    w.flow.handleAppState('active');
    await flush(10);
    assert.equal(view(w.flow).step, 'interrupted');
    assert.equal(w.driver.starts, 0, 'returning does not start the microphone');
    await w.flow.startRecording(); // only the user's tap
    await live(w.flow);
    assert.equal(w.driver.starts, 1);
  });
  test('LC18 (A) backgrounded while waiting for a previous sheet\'s cleanup: no capture after the wait', async () => {
    const w = await world({ cleanupWaitMs: 2000 });
    await w.flow.open();
    await speak(w);
    await until(w.flow, 'review');
    const slow = gate();
    const release = w.engine.release;
    w.engine.release = async () => { await slow.promise; return release(); };
    w.flow.discard();
    const closing = w.flow.dispose();
    const next = w.make();
    const opening = next.open();
    await flush(10);
    assert.equal(view(next).step, 'starting');
    next.handleAppState('background');
    slow.open();
    await closing;
    await opening;
    assert.deepEqual(view(next), { step: 'interrupted' });
    assert.equal(w.driver.starts, 1, 'only the first sheet ever started the microphone');
  });
  test('LC19 (C) Retry while the previous native job is unresolved: bounded wait → busy (no overlapping job); Retry succeeds once it settles', async () => {
    const engine = whisperLikeEngine();
    const w = await world({ engine, cleanupWaitMs: 40 });
    await w.flow.open();
    await speak(w);
    await waitFor(() => engine.active !== null, 'job 1');
    engine.abortGate = gate(); // the abort never gets a pool thread: job 1 keeps running natively
    void w.flow.cancelTranscription();
    w.flow.retry();
    const v = await until(w.flow, 'busy', 'the bounded wait to end in a busy state');
    assert.deepEqual(v, { step: 'busy', reason: 'transcription' });
    assert.equal(engine.jobs, 1, 'no second native job was started');
    assert.equal(w.recFs.files.size, 1, 'the WAV job 1 may still read is kept');
    await w.flow.retryBusy();
    assert.deepEqual(view(w.flow), { step: 'busy', reason: 'transcription' }, 'still unresolved: still busy, never overlapping');
    assert.equal(engine.jobs, 1);
    engine.abortGate.open(); // the abort finally runs; job 1 settles; its WAV is released
    await waitFor(() => w.recFs.files.size === 0, 'job 1 to settle and release its WAV');
    const retrying = w.flow.retryBusy();
    await waitFor(() => engine.active !== null, 'job 2 after Retry');
    engine.active.finish(false);
    await retrying;
    const r = await until(w.flow, 'review');
    assert.equal(r.text, 'A quiet garden. #2');
    assert.ok(!engine.log.includes('OVERLAP'));
    assert.ok(!engine.log.includes('abort-hits-job2'));
    assert.equal(w.flow.snapshot().recordingMs, 1500, 'the original recording was reused');
  });
  test('LC20 (C) Close from the busy state dismisses safely; native cleanup still completes in order', async () => {
    const engine = whisperLikeEngine();
    const w = await world({ engine, cleanupWaitMs: 40 });
    const o = owner();
    const controller = new VoiceSheetController(() => w.flow);
    const unmount = controller.mount(() => o.handlers, () => {});
    await speak(w);
    await waitFor(() => engine.active !== null, 'job 1');
    engine.abortGate = gate();
    controller.run((f) => { void f.cancelTranscription(); });
    controller.run((f) => f.retry());
    await until(w.flow, 'busy');
    controller.run((f) => f.discard());
    assert.equal(o.closes, 1);
    unmount();
    engine.abortGate.open();
    await settleAll();
    assert.equal(w.recFs.files.size, 0);
    assert.equal(engine.loaded, null, 'model released after the native job settled');
  });
});

