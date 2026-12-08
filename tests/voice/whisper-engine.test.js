// The Whisper engine adapter with whisper.rn stubbed (G). Moved from comparison.test.js when the
// Voice Lab and its Base/Small comparison runner were removed (Phase 1); fixtures use Small Q5_1.
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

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
    const info = await engine.load({ modelId: 'small-q5_1', modelUri: 'file:///m/small.bin', useGpu: true });
    assert.equal(info.gpu, false);
    assert.equal(info.gpuUnavailableReason, 'Metal is not supported');
    assert.ok(info.loadMs >= 0);
    assert.deepEqual(calls.at(-1), ['init', { filePath: 'file:///m/small.bin', useGpu: true, useCoreMLIos: false }]);
  });
  test('G2 transcription passes language and maxThreads; segments convert to milliseconds', async () => {
    const engine = new WhisperEngine();
    await engine.load({ modelId: 'small-q5_1', modelUri: '/m/small.bin', useGpu: true });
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
    await engine.load({ modelId: 'small-q5_1', modelUri: '/m/small.bin', useGpu: true });
    assert.throws(() => engine.transcribeFile('https://example.com/a.wav', { language: 'en' }), (e) => e.code === 'audio-not-local');
    assert.equal(calls.filter((c) => c[0] === 'transcribe').length, calls.slice(0, before).filter((c) => c[0] === 'transcribe').length);
  });
  test('G4 one job at a time: a second transcription while busy is refused', async () => {
    const engine = new WhisperEngine();
    await engine.load({ modelId: 'small-q5_1', modelUri: '/m/small.bin', useGpu: true });
    const first = engine.transcribeFile('/a.wav', { language: 'en' });
    assert.throws(() => engine.transcribeFile('/b.wav', { language: 'en' }), (e) => e.code === 'engine-busy');
    await first.promise;
    await engine.transcribeFile('/b.wav', { language: 'en' }).promise;
  });
});
