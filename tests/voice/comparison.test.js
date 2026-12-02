// Milestone 2: Base/Small comparison runner and the Whisper engine adapter (T, G).
require('./register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const { runTranscriptions, compareRuns, LAB_TRANSCRIBE_THREADS } = require('@/voice/eval/comparison');
const { VoiceError } = require('@/voice/errors');

/** Fake SpeechEngine that enforces one loaded context and logs every call. */
function fakeEngine(o = {}) {
  const e = {
    log: [],
    loaded: null,
    maxLoaded: 0,
    contexts: 0,
    stops: 0,
    holdTranscription: false,
    release: async () => { e.log.push('release'); if (e.loaded) e.contexts--; e.loaded = null; },
    isLoaded: () => e.loaded !== null,
    loadedModelId: () => e.loaded,
    async load({ modelId, modelUri, useGpu }) {
      e.log.push(`load ${modelId} ${modelUri} gpu=${useGpu}`);
      if (o.failLoad === modelId) throw new VoiceError('engine-init-failed');
      e.contexts++;
      e.maxLoaded = Math.max(e.maxLoaded, e.contexts);
      e.loaded = modelId;
      return { modelId, gpu: true, gpuUnavailableReason: null, loadMs: modelId === 'small-q5_1' ? 900 : 300 };
    },
    transcribeFile(uri, options) {
      e.log.push(`transcribe ${e.loaded} ${uri} ${options.language} threads=${options.threads}`);
      let finish;
      const promise = new Promise((resolve) => {
        finish = (aborted) => resolve({ text: o.texts?.[e.loaded] ?? 'and so my fellow americans', language: options.language, segments: [], elapsedMs: e.loaded === 'small-q5_1' ? 341 : 183, aborted });
      });
      if (!e.holdTranscription) finish(false);
      e.finish = finish;
      return { stop: async () => { e.stops++; finish(true); }, promise };
    },
  };
  return e;
}

const request = (over = {}) => ({
  audioUri: 'file:///cache/voice-recordings/rec-1764547200123-abcdefgh.wav',
  audioDurationMs: 11000,
  language: 'en',
  threads: LAB_TRANSCRIBE_THREADS,
  useGpu: true,
  modelIds: ['base-q5_1', 'small-q5_1'],
  reuseLoaded: false,
  releaseAfter: true,
  ...over,
});
const prepare = (log) => async (id) => { log.push(`prepare ${id}`); return `file:///cache/voice-models/ggml-${id}.bin`; };

describe('model comparison', () => {
  test('T1 same audio, language and threads for both models, run one after the other', async () => {
    const engine = fakeEngine();
    const runs = await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request()).promise;
    assert.deepEqual(runs.map((r) => r.status), ['done', 'done']);
    const transcribes = engine.log.filter((l) => l.startsWith('transcribe'));
    assert.deepEqual(transcribes, [
      'transcribe base-q5_1 file:///cache/voice-recordings/rec-1764547200123-abcdefgh.wav en threads=2',
      'transcribe small-q5_1 file:///cache/voice-recordings/rec-1764547200123-abcdefgh.wav en threads=2',
    ]);
  });
  test('T2 the previous model is released before the next loads; never two contexts at once', async () => {
    const engine = fakeEngine();
    await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request()).promise;
    assert.equal(engine.maxLoaded, 1);
    const iSmall = engine.log.findIndex((l) => l.startsWith('load small'));
    assert.equal(engine.log[iSmall - 2], 'release');
    assert.equal(engine.log.at(-1), 'release', 'released when the comparison ends');
    assert.equal(engine.loaded, null);
  });
  test('T3 model availability is re-checked (prepareForLoad) before every load', async () => {
    const engine = fakeEngine();
    await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request()).promise;
    assert.deepEqual(engine.log.filter((l) => l.startsWith('prepare') || l.startsWith('load')), [
      'prepare base-q5_1', 'load base-q5_1 file:///cache/voice-models/ggml-base-q5_1.bin gpu=true',
      'prepare small-q5_1', 'load small-q5_1 file:///cache/voice-models/ggml-small-q5_1.bin gpu=true',
    ]);
  });
  test('T4 load time and transcription time are reported separately; RTF uses transcription only', async () => {
    const engine = fakeEngine();
    const [base, small] = await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request()).promise;
    assert.equal(base.load.loadMs, 300);
    assert.equal(base.transcription.elapsedMs, 183);
    assert.ok(Math.abs(base.realTimeFactor - 183 / 11000) < 1e-12);
    assert.equal(small.load.loadMs, 900);
    assert.ok(Math.abs(small.realTimeFactor - 341 / 11000) < 1e-12);
    assert.equal(base.threads, 2);
  });
  test('T5 a score is computed only when a reference is given', async () => {
    const engine = fakeEngine({ texts: { 'base-q5_1': 'and so my yellow americans', 'small-q5_1': 'and so my fellow americans' } });
    const deps = { engine, prepareModel: prepare(engine.log) };
    const none = await runTranscriptions(deps, request()).promise;
    assert.ok(none.every((r) => r.score === null));
    const [b, s] = await runTranscriptions(deps, request({ reference: 'And so, my fellow Americans' })).promise;
    assert.equal(b.score.metric, 'WER');
    assert.equal(b.score.rate, 0.2);
    assert.equal(s.score.rate, 0);
    assert.deepEqual(compareRuns(b, s), { fasterModel: 'base-q5_1', speedRatio: 341 / 183, moreAccurateModel: 'small-q5_1' });
  });
  test('T6 an unavailable model fails on its own; the other model still runs', async () => {
    const engine = fakeEngine();
    const prepareModel = async (id) => { if (id === 'small-q5_1') throw new VoiceError('model-evicted'); return 'file:///m/' + id; };
    const runs = await runTranscriptions({ engine, prepareModel }, request({ modelIds: ['small-q5_1', 'base-q5_1'] })).promise;
    assert.equal(runs[0].status, 'failed');
    assert.equal(runs[0].error.code, 'model-evicted');
    assert.equal(runs[1].status, 'done');
  });
  test('T7 a load failure is reported as that model\'s error', async () => {
    const engine = fakeEngine({ failLoad: 'base-q5_1' });
    const [b, s] = await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request()).promise;
    assert.equal(b.error.code, 'engine-init-failed');
    assert.equal(s.status, 'done');
  });
  test('T8 cancel during transcription stops the job, skips the next model and releases the engine', async () => {
    const engine = fakeEngine();
    engine.holdTranscription = true;
    const job = runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request());
    await new Promise((r) => setImmediate(r));
    await job.cancel();
    const runs = await job.promise;
    assert.equal(engine.stops, 1);
    assert.deepEqual(runs.map((r) => r.status), ['cancelled', 'cancelled']);
    assert.equal(engine.log.filter((l) => l.startsWith('load')).length, 1);
    assert.equal(engine.loaded, null);
  });
  test('T9 single transcription reuses the loaded model (no reload) and keeps it loaded', async () => {
    const engine = fakeEngine();
    engine.loaded = 'base-q5_1';
    engine.contexts = 1;
    const [run] = await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request({ modelIds: ['base-q5_1'], reuseLoaded: true, releaseAfter: false })).promise;
    assert.equal(run.status, 'done');
    assert.equal(run.load, null);
    assert.ok(!engine.log.some((l) => l.startsWith('load') || l === 'release'));
    assert.equal(engine.loaded, 'base-q5_1');
  });
  test('T10 single transcription with another model loaded switches models (release first)', async () => {
    const engine = fakeEngine();
    engine.loaded = 'small-q5_1';
    engine.contexts = 1;
    await runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request({ modelIds: ['base-q5_1'], reuseLoaded: true, releaseAfter: false })).promise;
    assert.deepEqual(engine.log.slice(0, 3), ['release', 'prepare base-q5_1', 'load base-q5_1 file:///cache/voice-models/ggml-base-q5_1.bin gpu=true']);
    assert.equal(engine.maxLoaded, 1);
  });
  test('T12 cancel returns before native abort completes, but the run only settles after the native job (safe to delete the WAV)', async () => {
    const engine = fakeEngine();
    engine.holdTranscription = true;
    let nativeDone = false;
    const origTranscribe = engine.transcribeFile;
    engine.transcribeFile = (uri, options) => {
      const job = origTranscribe(uri, options);
      // whisper.rn's stop() only requests the abort; the native job finishes later.
      return { stop: async () => { engine.stops++; }, promise: job.promise.then((r) => { nativeDone = true; return r; }) };
    };
    const job = runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request({ modelIds: ['base-q5_1'] }));
    await new Promise((r) => setImmediate(r));
    await job.cancel();
    let settled = false;
    job.promise.then(() => { settled = true; });
    await new Promise((r) => setImmediate(r));
    assert.equal(settled, false, 'still waiting for the native job');
    engine.finish(true);
    const [run] = await job.promise;
    assert.ok(nativeDone && settled);
    assert.equal(run.status, 'cancelled');
  });
  test('T11 aborted engine result counts as cancelled, not as a transcript', async () => {
    const engine = fakeEngine();
    engine.holdTranscription = true;
    const job = runTranscriptions({ engine, prepareModel: prepare(engine.log) }, request({ modelIds: ['base-q5_1'] }));
    await new Promise((r) => setImmediate(r));
    engine.finish(true);
    const [run] = await job.promise;
    assert.equal(run.status, 'cancelled');
    assert.equal(run.transcription, null);
  });
});

describe('Whisper engine adapter (whisper.rn stubbed)', () => {
  const calls = [];
  const stubs = {
    'react-native': { TurboModuleRegistry: { get: () => ({}) } },
    'whisper.rn/index': {
      libVersion: '1.9.3',
      initWhisper: async (opts) => {
        calls.push(['init', opts]);
        return {
          gpu: false,
          reasonNoGPU: 'Metal is not supported',
          release: async () => calls.push(['release']),
          transcribe: (path, options) => {
            calls.push(['transcribe', path, options]);
            return { stop: async () => {}, promise: Promise.resolve({ result: ' hello ', language: 'en', segments: [{ text: 'hello', t0: 10, t1: 150 }], isAborted: false }) };
          },
        };
      },
    },
  };
  const originalLoad = Module._load;
  Module._load = function load(request, ...rest) {
    if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, ...rest);
  };
  const { WhisperEngine } = require('@/voice/engine/whisperEngine');
  Module._load = originalLoad;

  test('G1 load reports measured time and the actual GPU state/reason from the context', async () => {
    const engine = new WhisperEngine();
    const info = await engine.load({ modelId: 'base-q5_1', modelUri: 'file:///m/base.bin', useGpu: true });
    assert.equal(info.gpu, false);
    assert.equal(info.gpuUnavailableReason, 'Metal is not supported');
    assert.ok(info.loadMs >= 0);
    assert.deepEqual(calls.at(-1), ['init', { filePath: 'file:///m/base.bin', useGpu: true, useCoreMLIos: false }]);
  });
  test('G2 transcription passes language and maxThreads; segments convert to milliseconds', async () => {
    const engine = new WhisperEngine();
    await engine.load({ modelId: 'base-q5_1', modelUri: '/m/base.bin', useGpu: true });
    const r = await engine.transcribeFile('file:///cache/voice-recordings/rec.wav', { language: 'zh', threads: 2 }).promise;
    // Milestone 3.2: translate: false is now always sent explicitly (never translate to English).
    assert.deepEqual(calls.at(-1), ['transcribe', 'file:///cache/voice-recordings/rec.wav', { language: 'zh', translate: false, maxThreads: 2 }]);
    assert.equal(r.text, 'hello');
    assert.deepEqual(r.segments, [{ text: 'hello', startMs: 100, endMs: 1500 }]);
    await engine.transcribeFile('/a.wav', { language: 'en' }).promise;
    assert.deepEqual(calls.at(-1)[2], { language: 'en', translate: false });
  });
  test('G5 production recognition: language "auto" (whisper.rn otherwise defaults to "en") and translate false, 2 threads', async () => {
    const engine = new WhisperEngine();
    await engine.load({ modelId: 'small-q5_1', modelUri: '/m/small.bin', useGpu: true });
    await engine.transcribeFile('/a.wav', { language: 'auto', threads: 2 }).promise;
    assert.deepEqual(calls.at(-1)[2], { language: 'auto', translate: false, maxThreads: 2 });
  });
  test('G3 remote audio and models are refused before reaching whisper.rn', async () => {
    const engine = new WhisperEngine();
    const before = calls.length;
    await assert.rejects(engine.load({ modelId: 'x', modelUri: 'https://huggingface.co/x.bin', useGpu: true }), (e) => e.code === 'model-not-local');
    await engine.load({ modelId: 'base-q5_1', modelUri: '/m/base.bin', useGpu: true });
    assert.throws(() => engine.transcribeFile('https://example.com/a.wav', { language: 'en' }), (e) => e.code === 'audio-not-local');
    assert.equal(calls.filter((c) => c[0] === 'transcribe').length, calls.slice(0, before).filter((c) => c[0] === 'transcribe').length);
  });
  test('G4 one job at a time: a second transcription while busy is refused', async () => {
    const engine = new WhisperEngine();
    await engine.load({ modelId: 'base-q5_1', modelUri: '/m/base.bin', useGpu: true });
    const first = engine.transcribeFile('/a.wav', { language: 'en' });
    assert.throws(() => engine.transcribeFile('/b.wav', { language: 'en' }), (e) => e.code === 'engine-busy');
    await first.promise;
    await engine.transcribeFile('/b.wav', { language: 'en' }).promise;
  });
});
