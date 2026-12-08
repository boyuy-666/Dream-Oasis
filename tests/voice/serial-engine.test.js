// Milestone 3.1: serial engine queue — no overlapping native work, late aborts contained (SE).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { SerialSpeechEngine, serialEngine } = require('@/voice/engine/serialEngine');
const { whisperLikeEngine } = require('../helpers/fakes');
const { gate, waitFor, flush } = require('../helpers/async');

const opts = { language: 'en', threads: 2 };

describe('native abort hazard (whisper.rn 0.7.4 semantics)', () => {
  test('SE1 without the queue, a late abort of job 1 kills job 2 (the suspected device failure)', async () => {
    const raw = whisperLikeEngine();
    raw.abortGate = gate(); // the abort task is still waiting for a pool thread
    const job1 = raw.transcribeFile('/a.wav', opts);
    const stop1 = job1.stop(); // e.g. the app went to the background
    raw.active.finish(false); // job 1 completes on its own before the abort ran
    await job1.promise;
    const job2 = raw.transcribeFile('/a.wav', opts); // retry / resume starts immediately
    raw.abortGate.open();
    await stop1;
    const r2 = await job2.promise;
    assert.equal(r2.aborted, true, 'job 2 was aborted by job 1’s late abort');
    assert.ok(raw.log.includes('abort-hits-job2'));
  });
  test('SE2 through the serial queue the next job waits for the earlier abort; it is never hit', async () => {
    const raw = whisperLikeEngine();
    const engine = new SerialSpeechEngine(raw);
    raw.abortGate = gate();
    const job1 = engine.transcribeFile('/a.wav', opts);
    await waitFor(() => raw.active !== null, 'job 1 to start');
    const stop1 = job1.stop();
    raw.active.finish(false);
    const job2 = engine.transcribeFile('/a.wav', opts);
    await flush(10);
    assert.equal(raw.jobs, 1, 'job 2 has not reached native code while job 1’s abort is pending');
    raw.abortGate.open();
    await stop1;
    await waitFor(() => raw.active !== null, 'job 2 to start after the abort ran');
    raw.active.finish(false);
    const r2 = await job2.promise;
    assert.equal(r2.aborted, false);
    assert.ok(!raw.log.includes('abort-hits-job2'));
    assert.ok(!raw.log.includes('OVERLAP'));
    assert.equal((await job1.promise).aborted, false);
  });
});

describe('queue semantics', () => {
  test('SE3 load, transcription and release run strictly one after another, in call order', async () => {
    const raw = whisperLikeEngine();
    const engine = new SerialSpeechEngine(raw);
    const order = [];
    const load = engine.load({ modelId: 'small-q5_1', modelUri: '/m', useGpu: true }).then(() => order.push('load'));
    const job = engine.transcribeFile('/a.wav', opts);
    const jobDone = job.promise.then(() => order.push('job'));
    const release = engine.release().then(() => order.push('release'));
    await waitFor(() => raw.active !== null, 'the job to start');
    assert.deepEqual(order, ['load']);
    assert.equal(raw.loaded, 'small-q5_1', 'release has not overtaken the running job');
    raw.active.finish(false);
    await Promise.all([load, jobDone, release]);
    assert.deepEqual(order, ['load', 'job', 'release']);
    assert.equal(raw.loaded, null);
  });
  test('SE4 a job stopped before its turn never reaches native code', async () => {
    const raw = whisperLikeEngine({ autoFinish: true });
    const engine = new SerialSpeechEngine(raw);
    const first = engine.transcribeFile('/a.wav', opts);
    const second = engine.transcribeFile('/b.wav', opts);
    await second.stop();
    const r = await second.promise;
    assert.equal(r.aborted, true);
    await first.promise;
    assert.equal(raw.jobs, 1);
  });
  test('SE5 a stop after the job finished is ignored (cannot abort a later job)', async () => {
    const raw = whisperLikeEngine({ autoFinish: true });
    const engine = new SerialSpeechEngine(raw);
    const first = engine.transcribeFile('/a.wav', opts);
    await first.promise;
    raw.abortGate = gate();
    const second = engine.transcribeFile('/b.wav', { ...opts });
    await first.stop(); // late
    raw.abortGate.open();
    const r = await second.promise;
    assert.equal(r.aborted, false);
    assert.ok(!raw.log.some((l) => l.startsWith('abort-requested')));
  });
  test('SE6 beforeStart is checked at the front of the queue (e.g. app went to the background meanwhile)', async () => {
    const raw = whisperLikeEngine();
    const engine = new SerialSpeechEngine(raw);
    const blocker = engine.transcribeFile('/a.wav', opts);
    let active = true;
    const guarded = engine.transcribeFile('/b.wav', { ...opts, beforeStart: () => active });
    await waitFor(() => raw.active !== null, 'the first job to start');
    active = false;
    raw.active.finish(false);
    await blocker.promise;
    assert.equal((await guarded.promise).aborted, true);
    assert.equal(raw.jobs, 1, 'no inference was started');
  });
  test('SE7 ensureLoaded loads once, resolves the model location inside the queue, and reuses the loaded model', async () => {
    const raw = whisperLikeEngine();
    const engine = new SerialSpeechEngine(raw);
    let resolved = 0;
    const info = await engine.ensureLoaded('small-q5_1', () => { resolved++; return '/m'; }, true);
    assert.equal(info.modelId, 'small-q5_1');
    assert.equal(await engine.ensureLoaded('small-q5_1', () => { resolved++; return '/m'; }, true), null);
    assert.equal(resolved, 1);
    // Phase 1: this step used Base (a second model) to force a load; with Small as the only model,
    // the released engine forces it instead (the real case: the model was unloaded, then evicted).
    await engine.release();
    await assert.rejects(engine.ensureLoaded('small-q5_1', () => { throw Object.assign(new Error('evicted'), { code: 'model-evicted' }); }, true), /evicted/);
    assert.equal(engine.queued, 0, 'a failed step does not block the queue');
  });
  test('SE8 whenIdle resolves only when nothing is queued or running; serialEngine() returns one shared queue', async () => {
    const raw = whisperLikeEngine();
    const a = serialEngine(raw);
    assert.equal(serialEngine(raw), a);
    assert.equal(serialEngine(a), a);
    const job = a.transcribeFile('/a.wav', opts);
    let idle = false;
    a.whenIdle().then(() => { idle = true; });
    await waitFor(() => raw.active !== null, 'the job to start');
    await flush(5);
    assert.equal(idle, false);
    raw.active.finish(false);
    await job.promise;
    await waitFor(() => idle, 'the queue to become idle');
  });
});
