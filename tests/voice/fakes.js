// Shared in-memory fakes for the Milestone 3 voice-flow tests (not a test file itself).
const C = require('@/voice/models/catalog');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

/**
 * Waits until `condition()` is true, checking after every turn of the event loop. Bounded: fails
 * with `description` after `timeoutMs` instead of hanging. Use this, never a fixed sleep, before
 * asserting on asynchronous progress (timer granularity differs between machines; ~15.6 ms on Windows).
 */
async function waitFor(condition, description, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out after ${timeoutMs} ms waiting for: ${description}`);
    await new Promise((r) => setImmediate(r));
    if (!condition()) await sleep(1);
  }
}

/** A promise the test resolves by hand (deterministic stand-in for slow native work). */
function gate() {
  let open;
  const promise = new Promise((r) => { open = r; });
  return { promise, open };
}

/** ModelFileSystem with scripted downloads (same behaviour as the Milestone 1 tests). */
function fakeModelFs(o = {}) {
  const files = new Map();
  const log = [];
  const fs = {
    files, log, free: o.free ?? 10e9, failDownload: false, delayMs: o.delayMs ?? 2, hash: o.hash, holdDownload: false, release: null,
    held: false,
    heldWaiters: [],
    /** Resolves once a download with `holdDownload` is paused at its hold point (after 2 of 4 progress steps). */
    whenHeld() {
      return fs.held ? Promise.resolve() : new Promise((r) => fs.heldWaiters.push(r));
    },
    ensureDir() {},
    exists: (n) => files.has(n),
    size: (n) => (files.has(n) ? files.get(n).size : null),
    remove(n) { files.delete(n); log.push('rm ' + n); },
    async rename(a, b) { files.set(b, files.get(a)); files.delete(a); },
    async sha256(n) { return files.get(n).sha; },
    readText: (n) => (files.has(n) ? files.get(n).text : null),
    writeText(n, t) { files.set(n, { text: t, size: t.length }); },
    availableBytes: () => fs.free,
    uri: (n) => 'file:///cache/voice-models/' + n,
    download(url, name, onProgress) {
      log.push('dl ' + url);
      let cancelled = false;
      const promise = (async () => {
        const spec = C.WHISPER_MODELS.find((m) => url.endsWith(m.fileName));
        files.set(name, { size: 1, sha: 'x' });
        for (let i = 1; i <= 4; i++) {
          await sleep(fs.delayMs);
          if (cancelled) throw new Error('cancelled by user');
          if (fs.failDownload && i === 2) throw new Error('The Internet connection appears to be offline.');
          onProgress(Math.round((spec.bytes * i) / 4), spec.bytes);
          if (fs.holdDownload && i === 2) {
            await new Promise((r) => {
              fs.release = () => { fs.held = false; r(); };
              fs.held = true;
              for (const w of fs.heldWaiters.splice(0)) w();
            });
          }
        }
        files.set(name, { size: spec.bytes, sha: fs.hash ?? spec.sha256 });
      })();
      return { promise, cancel: () => { cancelled = true; if (fs.release) fs.release(); } };
    },
  };
  return fs;
}

/** RecordingFileSystem in memory. */
function fakeRecordingFs() {
  const files = new Map();
  return {
    files,
    ensureDir() {},
    list: () => [...files.keys()],
    exists: (n) => files.has(n),
    size: (n) => (files.has(n) ? files.get(n).byteLength : null),
    write(n, bytes) { files.set(n, bytes.slice()); },
    read: (n) => files.get(n),
    remove(n) { files.delete(n); },
    uri: (n) => 'file:///cache/voice-recordings/' + n,
  };
}

/** CaptureDriver: `emit(ms, amplitude)` delivers 16 kHz mono int16 audio. */
function fakeDriver(o = {}) {
  const d = {
    permission: o.permission ?? 'granted', promptAnswer: o.promptAnswer ?? 'granted', prompts: 0, starts: 0, stops: 0, live: 0, onChunk: null,
    async getPermission() { return d.permission; },
    async requestPermission() { d.prompts++; if (d.permission === 'undetermined') d.permission = d.promptAnswer; return d.permission; },
    async start(format, onChunk) {
      d.starts++;
      d.live++;
      d.onChunk = onChunk;
      let stopped = false;
      const handle = { async stop() { if (stopped) return; stopped = true; d.stops++; d.live--; } };
      if (o.startPending) return new Promise((resolve) => { d.resolveStart = () => resolve(handle); });
      return handle;
    },
    emit(ms, amplitude = 0.3) {
      const n = Math.round((ms * 16000) / 1000);
      const bytes = new Uint8Array(n * 2);
      const v = new DataView(bytes.buffer);
      for (let i = 0; i < n; i++) v.setInt16(i * 2, Math.round(amplitude * 32767 * Math.sin(i / 3)), true);
      d.onChunk({ data: bytes.buffer, sampleRate: 16000, channels: 1 });
    },
  };
  return d;
}

/** SpeechEngine that records calls; transcriptions can be held to test ordering. */
function fakeEngine(o = {}) {
  const e = {
    log: [], loaded: null, busy: false, text: o.text ?? 'I was walking through a quiet garden.', hold: false, pending: [], failLoad: null, failTranscribe: null,
    isAvailable: () => true,
    isLoaded: () => e.loaded !== null,
    loadedModelId: () => e.loaded,
    async release() { if (e.busy) throw Object.assign(new Error('busy'), { code: 'engine-busy' }); e.log.push('release'); e.loaded = null; },
    async load({ modelId, modelUri, useGpu }) {
      e.log.push(`load ${modelId} gpu=${useGpu} ${modelUri}`);
      if (e.failLoad) throw e.failLoad;
      e.loaded = modelId;
      return { modelId, gpu: true, gpuUnavailableReason: null, loadMs: 5 };
    },
    transcribeFile(uri, options) {
      if (e.busy) e.log.push('OVERLAP');
      e.log.push(`transcribe ${uri} ${options.language} threads=${options.threads}`);
      e.busy = true;
      let finish;
      let settled = false;
      const promise = new Promise((resolve, reject) => {
        finish = (aborted) => {
          if (settled) return;
          settled = true;
          e.busy = false;
          e.log.push(aborted ? 'native-aborted' : 'native-done');
          if (e.failTranscribe && !aborted) reject(e.failTranscribe);
          else resolve({ text: aborted ? '' : e.text, language: options.language, segments: [], elapsedMs: 10, aborted });
        };
      });
      e.pending.push(finish);
      if (!e.hold) setImmediate(() => finish(false));
      // whisper.rn's stop() only requests the abort; the job settles a moment later.
      return { stop: async () => { e.log.push('abort-requested'); setImmediate(() => finish(true)); }, promise };
    },
    async bench() { throw new Error('unused'); },
    name: 'fake', version: null,
  };
  return e;
}

function memoryStorage() {
  const map = new Map();
  return { map, async getItem(k) { return map.has(k) ? map.get(k) : null; }, async setItem(k, v) { map.set(k, v); }, async removeItem(k) { map.delete(k); } };
}

module.exports = { sleep, flush, waitFor, gate, fakeModelFs, fakeRecordingFs, fakeDriver, fakeEngine, memoryStorage };
