// Milestone 3: record → transcribe → review flow (VF).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const C = require('@/voice/models/catalog');
const { ModelManager } = require('@/voice/models/modelManager');
const { ModelSetup } = require('@/voice/flow/modelSetup');
const { VoiceFlow, voiceTeardownSettled } = require('@/voice/flow/voiceFlow');
const { RecordingSession, whenMicrophoneFree, isMicrophoneBusy } = require('@/voice/audio/recordingSession');
const { RecordingStore } = require('@/voice/audio/recordingFiles');
const { VOICE_LANGUAGE_KEY } = require('@/voice/preferences');
const { fakeModelFs, fakeRecordingFs, fakeDriver, fakeEngine } = require('../helpers/fakes');
const { flush, waitFor, gate } = require('../helpers/async');
const { memoryStorage } = require('../helpers/storage');

const small = C.getModelSpec('small-q5_1');

async function world(o = {}) {
  const modelFs = fakeModelFs();
  const manager = new ModelManager(modelFs);
  if (o.modelReady !== false) await manager.download('small-q5_1').promise;
  const setup = new ModelSetup(manager, 'small-q5_1');
  const engine = fakeEngine(o.engine);
  const recFs = fakeRecordingFs();
  const store = new RecordingStore(recFs);
  const driver = fakeDriver(o.driver);
  const storage = memoryStorage();
  if (o.language) storage.map.set(VOICE_LANGUAGE_KEY, o.language);
  const sessions = [];
  const flow = new VoiceFlow({
    setup, manager, engine, store, storage, whenMicrophoneFree, modelId: 'small-q5_1',
    createSession: () => { const s = new RecordingSession(driver, { stallMs: 60000, firstChunkMs: 60000 }); sessions.push(s); return s; },
  });
  const steps = [];
  flow.subscribe((s) => { const k = s.view.step + (s.view.phase ? ':' + s.view.phase : ''); if (steps.at(-1) !== k) steps.push(k); });
  return { modelFs, manager, setup, engine, recFs, store, driver, storage, flow, steps, sessions };
}
const view = (w) => w.flow.snapshot().view;
async function until(w, step, ms = 5000) {
  await waitFor(() => view(w).step === step, `flow step ${step} (now ${JSON.stringify(view(w)).slice(0, 160)})`, ms);
  return view(w);
}
/** Waits for the fake engine to have started `n` native transcriptions. */
const nativeJobs = (w, n = 1) => waitFor(() => w.engine.pending.length >= n, `${n} native transcription job(s)`);
const recordingLive = (w) => waitFor(() => view(w).step === 'recording' && view(w).rec.state === 'recording', 'the microphone to be recording');
/** Records `ms` of audio (default 1.5 s) and finishes. */
async function speak(w, ms = 1500, amplitude = 0.3) {
  await recordingLive(w);
  for (let t = 0; t < ms; t += 100) w.driver.emit(100, amplitude);
  w.flow.finishRecording();
}
async function done(w) {
  await w.flow.dispose();
  await voiceTeardownSettled(2000);
  assert.equal(isMicrophoneBusy(), false);
}

describe('opening: setup routing', () => {
  test('VF1 ready model: the microphone opens directly (no setup), permission asked only now', async () => {
    const w = await world({ driver: { permission: 'undetermined' } });
    assert.equal(w.driver.prompts, 0);
    await w.flow.open();
    await until(w, 'recording');
    assert.ok(!w.steps.includes('setup'));
    assert.equal(w.driver.prompts, 1);
    await done(w);
  });
  test('VF2 missing model: setup first, microphone untouched; Download → ready → Start recording', async () => {
    const w = await world({ modelReady: false });
    await w.flow.open();
    const v = await until(w, 'setup');
    assert.deepEqual(v.setup, { kind: 'needs-download', reason: 'missing' });
    assert.equal(w.driver.starts, 0);
    w.flow.download();
    await waitFor(() => view(w).setup.kind === 'ready', 'the model to be ready');
    assert.equal(w.driver.starts, 0, 'recording does not start by itself after the download');
    await w.flow.startRecording();
    await until(w, 'recording');
    await done(w);
  });
  test('VF3 Maybe Later from setup: closes, nothing downloaded, nothing recorded', async () => {
    const w = await world({ modelReady: false });
    await w.flow.open();
    await until(w, 'setup');
    await w.flow.discard();
    assert.deepEqual(view(w), { step: 'closed', reason: 'discarded' });
    assert.ok(!w.modelFs.log.some((l) => l.includes('small')));
    assert.equal(w.driver.starts, 0);
    await done(w);
  });
  test('VF4 Start recording is refused while the model is not ready', async () => {
    const w = await world({ modelReady: false });
    await w.flow.open();
    await until(w, 'setup');
    await w.flow.startRecording();
    assert.equal(view(w).step, 'setup');
    assert.equal(w.driver.starts, 0);
    await done(w);
  });
});

describe('record then transcribe', () => {
  test('VF5 no inference while recording; after Finish: Small loads (Metal requested), 2 threads, review', async () => {
    const w = await world();
    await w.flow.open();
    await speak(w, 1500);
    assert.ok(!w.engine.log.some((l) => l.startsWith('transcribe')), 'nothing transcribed while recording');
    const v = await until(w, 'review');
    assert.equal(v.text, 'I was walking through a quiet garden.');
    assert.equal(v.rawText, 'I was walking through a quiet garden.');
    assert.ok(w.engine.log.some((l) => l === `load small-q5_1 gpu=true file:///cache/voice-models/${small.fileName}`));
    // Milestone 3.2: Whisper detects the spoken language ('auto'); it is never fixed to English.
    assert.ok(w.engine.log.some((l) => /^transcribe file:\/\/\/cache\/voice-recordings\/rec-\d{13}-[a-z0-9]{8}\.wav auto threads=2$/.test(l)));
    assert.deepEqual(w.steps.slice(0, 2), ['starting', 'recording']);
    assert.ok(w.steps.includes('transcribing:loading') && w.steps.includes('transcribing:transcribing'));
    assert.equal(w.driver.live, 0, 'microphone released before transcription');
    await done(w);
  });
  test('VF6 the temporary WAV exists only while the native job runs, and is deleted after it settles', async () => {
    const w = await world({ engine: {} });
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await until(w, 'transcribing');
    await nativeJobs(w);
    assert.equal(w.recFs.files.size, 1);
    w.engine.pending[0](false);
    await until(w, 'review');
    await flush();
    assert.equal(w.recFs.files.size, 0);
    await done(w);
  });
  test('VF7 cancel transcription: file kept until the native abort settles; recording kept for Retry', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await nativeJobs(w);
    const cancelling = w.flow.cancelTranscription();
    assert.equal(view(w).step, 'transcription-error');
    assert.equal(w.recFs.files.size, 1, 'not deleted while whisper may still read it');
    await cancelling;
    await waitFor(() => w.engine.log.includes('native-aborted'), 'the native abort to settle');
    await waitFor(() => w.recFs.files.size === 0, 'the WAV to be released after the native job settled');
    assert.ok(w.engine.log.includes('abort-requested') && w.engine.log.includes('native-aborted'));
    assert.ok(w.engine.log.indexOf('abort-requested') < w.engine.log.indexOf('native-aborted'));
    assert.ok(w.flow.snapshot().recordingMs >= 1500);
    w.engine.hold = false;
    w.flow.retry();
    assert.equal((await until(w, 'review')).text, 'I was walking through a quiet garden.');
    assert.equal(w.driver.starts, 1, 'retry reuses the recording');
    await done(w);
  });
  test('VF8 retry while the previous native job is still settling never overlaps jobs; only the newest result counts', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await nativeJobs(w);
    w.engine.text = 'first';
    await w.flow.cancelTranscription();
    w.flow.retry();
    w.engine.text = 'second';
    await nativeJobs(w, 2);
    w.engine.pending[1](false);
    assert.equal((await until(w, 'review')).text, 'second');
    assert.ok(!w.engine.log.includes('OVERLAP'));
    await done(w);
  });
  test('VF9 transcription failure keeps the recording; Retry works without recording again', async () => {
    const w = await world();
    w.engine.failTranscribe = new Error('whisper_full failed');
    await w.flow.open();
    await speak(w);
    const v = await until(w, 'transcription-error');
    assert.equal(v.error.code, 'transcription-failed');
    assert.equal(v.needsModel, false);
    assert.equal(w.recFs.files.size, 0);
    w.engine.failTranscribe = null;
    w.flow.retry();
    await until(w, 'review');
    assert.equal(w.driver.starts, 1);
    await done(w);
  });
  test('VF10 model purged after setup: error asks to download again; after download the kept recording is transcribed', async () => {
    const w = await world();
    await w.flow.open();
    await until(w, 'recording');
    w.modelFs.files.delete(small.fileName); // iOS purges the cache while recording
    await speak(w);
    const v = await until(w, 'transcription-error');
    assert.equal(v.error.code, 'model-evicted');
    assert.equal(v.needsModel, true);
    await w.flow.redownloadModel();
    assert.deepEqual(view(w).setup, { kind: 'needs-download', reason: 'evicted' });
    w.flow.download();
    await waitFor(() => view(w).setup.kind === 'ready', 'the model to be ready');
    w.flow.transcribeKeptRecording();
    await until(w, 'review');
    assert.equal(w.driver.starts, 1);
    await done(w);
  });
  test('VF11 no meaningful text ([BLANK_AUDIO]) → no-speech with Retry / Record again', async () => {
    const w = await world({ engine: { text: ' [BLANK_AUDIO] ' } });
    await w.flow.open();
    await speak(w, 1500, 0.0004);
    assert.deepEqual(await until(w, 'no-speech'), { step: 'no-speech', silent: true });
    await w.flow.recordAgain();
    await until(w, 'recording');
    await done(w);
  });
  test('VF12 silent recording or a known invented phrase → review with a hallucination warning', async () => {
    const quiet = await world({ engine: { text: 'Thank you.' } });
    await quiet.flow.open();
    await speak(quiet, 1500, 0.0004);
    const a = await until(quiet, 'review');
    assert.equal(a.silent, true);
    assert.equal(a.possibleHallucination, true);
    await done(quiet);
    const loud = await world({ engine: { text: '字幕由Amara.org社区提供' } });
    await loud.flow.open();
    await speak(loud, 1500, 0.3);
    const b = await until(loud, 'review');
    assert.equal(b.silent, false);
    assert.equal(b.possibleHallucination, true);
    await done(loud);
  });
  test('VF13 microphone permission denied → mic-error, no engine work', async () => {
    const w = await world({ driver: { permission: 'undetermined', promptAnswer: 'blocked' } });
    await w.flow.open();
    const v = await until(w, 'mic-error');
    assert.equal(v.error.code, 'mic-permission-denied');
    assert.equal(v.permission, 'blocked');
    assert.equal(w.engine.log.length, 0);
    await done(w);
  });
  test('VF14 Cancel while recording discards and closes; microphone released, nothing transcribed', async () => {
    const w = await world();
    await w.flow.open();
    await until(w, 'recording');
    w.driver.emit(500);
    await w.flow.cancelRecording();
    assert.deepEqual(view(w), { step: 'closed', reason: 'discarded' });
    assert.equal(w.driver.live, 0);
    assert.ok(!w.engine.log.some((l) => l.startsWith('transcribe')));
    await done(w);
  });
});

describe('review and confirmation', () => {
  test('VF15 Add to Dream returns the reviewed text exactly once, then the flow is closed', async () => {
    const w = await world();
    await w.flow.open();
    await speak(w);
    await until(w, 'review');
    assert.equal(w.flow.confirm(), 'I was walking through a quiet garden.');
    assert.equal(w.flow.confirm(), null);
    assert.equal(w.flow.confirm(), null);
    // Milestone 3.1 dismissal contract: the closed state carries the confirmed text (delivered once by the sheet).
    assert.deepEqual(view(w), { step: 'closed', reason: 'confirmed', text: 'I was walking through a quiet garden.' });
    await done(w);
  });
  test('VF16 edited text is what gets added (trimmed); empty text cannot be added', async () => {
    const w = await world();
    await w.flow.open();
    await speak(w);
    await until(w, 'review');
    w.flow.setReviewText('   ');
    assert.equal(w.flow.confirm(), null);
    assert.equal(view(w).step, 'review');
    w.flow.setReviewText('  A quiet garden, and a lantern.  ');
    assert.equal(w.flow.snapshot().view.rawText, 'I was walking through a quiet garden.', 'raw output kept for the session');
    assert.equal(w.flow.confirm(), 'A quiet garden, and a lantern.');
    await done(w);
  });
  test('VF17 Record again records anew, keeping the previous recording until the new one replaces it; Discard closes without text', async () => {
    const w = await world();
    await w.flow.open();
    await speak(w);
    await until(w, 'review');
    await w.flow.recordAgain();
    await until(w, 'recording');
    // Milestone 3.1: the previous recording stays available (for Retry) until it is replaced.
    assert.equal(w.flow.snapshot().recordingMs, 1500);
    await speak(w, 2500);
    await until(w, 'review');
    assert.equal(w.flow.snapshot().recordingMs, 2500, 'replaced by the new recording');
    await w.flow.discard();
    assert.equal(w.flow.confirm(), null);
    assert.equal(w.driver.starts, 2);
    await done(w);
  });
});

describe('language preference', () => {
  // Milestone 3.2 changed the requirement: no stored speech language and no UI language reach
  // Whisper any more; every transcription requests automatic detection, and the detected
  // language is kept on the review state for diagnostics.
  test('VF18 every transcription requests automatic language detection; a legacy stored language is ignored', async () => {
    const w = await world({ language: 'zh', engine: { detected: 'zh' } }); // 'zh' left over in the old speech-language key
    await w.flow.open();
    await until(w, 'recording');
    await flush();
    assert.equal(w.flow.snapshot().language, 'auto');
    await speak(w);
    const v = await until(w, 'review');
    assert.equal(v.detectedLanguage, 'zh');
    assert.ok(w.engine.log.some((l) => / auto threads=2$/.test(l)));
    w.flow.retry();
    await until(w, 'transcribing');
    await until(w, 'review');
    assert.ok(w.engine.log.filter((l) => l.startsWith('transcribe')).every((l) => l.endsWith(' auto threads=2')));
    assert.equal(w.storage.map.get(VOICE_LANGUAGE_KEY), 'zh', 'the legacy key is neither read nor rewritten');
    await done(w);
  });
  test('VF19 the flow offers no language control; recognition stays automatic across retries', async () => {
    const w = await world({ engine: { detected: 'en' } });
    assert.equal(typeof w.flow.setLanguage, 'undefined');
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await until(w, 'transcribing');
    assert.equal(w.flow.snapshot().language, 'auto');
    w.engine.hold = false;
    await nativeJobs(w);
    w.engine.pending[0](false);
    const v = await until(w, 'review');
    assert.equal(v.detectedLanguage, 'en');
    await done(w);
  });
});

describe('lifecycle and resources', () => {
  test('VF20 backgrounded during transcription: abort, pause, then resume automatically when active', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await nativeJobs(w);
    w.flow.handleAppState('background');
    assert.deepEqual(view(w), { step: 'transcribing', phase: 'paused' });
    await waitFor(() => w.engine.log.includes('native-aborted'), 'the background abort to settle');
    await flush(10);
    assert.ok(w.engine.log.includes('native-aborted'));
    assert.equal(view(w).phase, 'paused');
    w.engine.hold = false;
    w.flow.handleAppState('active');
    assert.equal((await until(w, 'review')).text, 'I was walking through a quiet garden.');
    assert.ok(!w.engine.log.includes('OVERLAP'));
    await done(w);
  });
  test('VF21 backgrounded while recording: recording stops and keeps audio; transcription waits for the foreground', async () => {
    const w = await world();
    await w.flow.open();
    await recordingLive(w);
    for (let i = 0; i < 15; i++) w.driver.emit(100);
    w.flow.handleAppState('background');
    await waitFor(() => view(w).step === 'transcribing', 'the stopped recording to reach transcription');
    await flush(10);
    assert.deepEqual(view(w), { step: 'transcribing', phase: 'paused' });
    assert.ok(!w.engine.log.some((l) => l.startsWith('transcribe') || l.startsWith('load')), 'no GPU work in the background');
    w.flow.handleAppState('active');
    await until(w, 'review');
    await done(w);
  });
  test('VF22 closing during transcription: abort → native settles → WAV deleted → engine released (in that order)', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await nativeJobs(w);
    const order = [];
    const origRelease = w.store.release.bind(w.store);
    w.store.release = (n) => { order.push('file-released'); return origRelease(n); };
    const origEngineRelease = w.engine.release;
    w.engine.release = async () => { order.push('engine-released'); return origEngineRelease(); };
    const origLog = w.engine.log.push.bind(w.engine.log);
    w.engine.log.push = (x) => { if (x === 'native-aborted' || x === 'abort-requested') order.push(x); return origLog(x); };
    await w.flow.dispose();
    assert.deepEqual(order, ['abort-requested', 'native-aborted', 'file-released', 'engine-released']);
    assert.equal(w.recFs.files.size, 0);
    assert.equal(w.engine.loaded, null);
    await done(w);
  });
  test('VF23 reopening while the previous flow is still releasing waits for it (no overlap, mic free)', async () => {
    const a = await world();
    a.engine.hold = true;
    await a.flow.open();
    await speak(a);
    await nativeJobs(a);
    const slowRelease = gate(); // native model release still running when the sheet is reopened
    a.engine.release = async () => { await slowRelease.promise; a.engine.loaded = null; a.engine.log.push('release'); };
    const closing = a.flow.dispose();
    const b = new VoiceFlow({
      setup: a.setup, manager: a.manager, engine: a.engine, store: a.store, storage: a.storage, whenMicrophoneFree, modelId: 'small-q5_1',
      createSession: () => new RecordingSession(a.driver, { stallMs: 60000, firstChunkMs: 60000 }),
    });
    const opening = b.open();
    await flush(10);
    assert.equal(b.snapshot().view.step, 'starting', 'waits for the previous teardown');
    assert.equal(a.driver.starts, 1, 'the new sheet has not touched the microphone yet');
    slowRelease.open();
    await closing;
    await opening;
    assert.equal(b.snapshot().view.step, 'recording');
    assert.ok(!a.engine.log.includes('OVERLAP'));
    await b.dispose();
    await voiceTeardownSettled(2000);
  });
  test('VF24 orphaned WAVs are cleaned on open; a file still in use is never deleted', async () => {
    const w = await world();
    w.recFs.files.set('rec-1764547200000-abcdefgh.wav', new Uint8Array(44));
    const inUse = w.store.save(new Uint8Array(32000), { sampleRate: 16000, channels: 1 });
    await w.flow.open();
    await until(w, 'recording');
    assert.deepEqual([...w.recFs.files.keys()], [inUse.name]);
    w.store.release(inUse.name);
    await done(w);
  });
  test('VF25 dispose while the microphone start is still pending keeps the lock until native settles', async () => {
    const w = await world({ driver: { startPending: true } });
    const opening = w.flow.open();
    await waitFor(() => typeof w.driver.resolveStart === 'function', 'the native microphone start to be pending');
    const closing = w.flow.dispose();
    await flush(10);
    assert.equal(isMicrophoneBusy(), true);
    w.driver.resolveStart();
    await closing;
    await opening;
    await voiceTeardownSettled(2000);
    assert.equal(w.driver.live, 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('VF26 "inactive" (permission prompt, Control Center) never pauses transcription', async () => {
    const w = await world();
    await w.flow.open();
    await speak(w);
    w.flow.handleAppState('inactive');
    await until(w, 'review');
    assert.ok(!w.steps.includes('transcribing:paused'));
    w.flow.handleAppState('active');
    await done(w);
  });
  test('VF27 Continue writing: closing the sheet keeps the download going; reopening shows real progress, then ready', async () => {
    const w = await world({ modelReady: false });
    w.modelFs.holdDownload = true;
    await w.flow.open();
    await until(w, 'setup');
    w.flow.download();
    await w.modelFs.whenHeld(); // download is mid-way (held at 2 of 4 progress steps)
    await w.flow.dispose(); // "Continue writing" closes the sheet
    await voiceTeardownSettled(2000);
    assert.equal(w.manager.isDownloading('small-q5_1'), true, 'download survives closing the sheet');
    const again = new VoiceFlow({
      setup: w.setup, manager: w.manager, engine: w.engine, store: w.store, storage: w.storage, whenMicrophoneFree, modelId: 'small-q5_1',
      createSession: () => new RecordingSession(w.driver, { stallMs: 60000, firstChunkMs: 60000 }),
    });
    await again.open();
    const shown = again.snapshot().view;
    assert.equal(shown.step, 'setup');
    assert.equal(shown.setup.kind, 'downloading');
    assert.ok(shown.setup.bytesWritten > 0 && shown.setup.totalBytes === small.bytes);
    again.download(); // tapping Download again never starts a second download
    w.modelFs.holdDownload = false;
    w.modelFs.release();
    await waitFor(() => again.snapshot().view.setup.kind === 'ready', 'the continued download to finish');
    assert.equal(w.modelFs.log.filter((l) => l.startsWith('dl ')).length, 1);
    assert.equal(w.driver.starts, 0, 'recording waits for Start recording');
    await again.startRecording();
    assert.equal(again.snapshot().view.step, 'recording');
    await again.dispose();
    await voiceTeardownSettled(2000);
  });
  test('VF28 rapid background/foreground toggles during transcription: one result, no overlapping native jobs', async () => {
    const w = await world();
    w.engine.hold = true;
    await w.flow.open();
    await speak(w);
    await nativeJobs(w);
    const reviews = [];
    w.flow.subscribe((s) => { if (s.view.step === 'review') reviews.push(s.view.text); });
    for (let i = 0; i < 5; i++) {
      w.flow.handleAppState('background');
      w.flow.handleAppState('active');
    }
    await waitFor(() => w.engine.log.includes('native-aborted'), 'the first native job to abort');
    w.engine.hold = false;
    for (const finish of w.engine.pending) finish(false); // late native completions of older runs
    await until(w, 'review');
    await waitFor(() => w.recFs.files.size === 0, 'every run to release its WAV');
    await flush(10); // any stale run would have published by now
    assert.ok(!w.engine.log.includes('OVERLAP'));
    assert.equal(new Set(reviews).size, 1);
    assert.equal(reviews.length, 1, 'exactly one result is shown');
    assert.equal(w.recFs.files.size, 0, 'every run released its WAV');
    await done(w);
  });
});
