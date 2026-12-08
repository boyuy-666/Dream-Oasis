// Milestone 2: temporary recording files — naming, WAV on disk, path safety and cleanup (F).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { RecordingStore, isRecordingFileName, newRecordingFileName, RECORDINGS_DIR_NAME } = require('@/voice/audio/recordingFiles');
const { parseWav } = require('@/voice/audio/wav');
const { VoiceError } = require('@/voice/errors');

const FORMAT = { sampleRate: 16000, channels: 1 };
const codeOf = (fn) => {
  try { fn(); return null; } catch (e) { return e instanceof VoiceError ? e.code : String(e); }
};

/** In-memory RecordingFileSystem; `files` maps names to bytes. */
function fakeFs() {
  const files = new Map();
  const fs = {
    files,
    removed: [],
    shortWrite: false,
    ensureDir() {},
    list: () => [...files.keys()],
    exists: (n) => files.has(n),
    size: (n) => (files.has(n) ? files.get(n).byteLength : null),
    write(n, bytes) { files.set(n, fs.shortWrite ? bytes.slice(0, bytes.byteLength - 10) : bytes.slice()); },
    read: (n) => files.get(n),
    remove(n) { files.delete(n); fs.removed.push(n); },
    uri: (n) => `file:///var/mobile/Containers/Data/Application/X/Library/Caches/${RECORDINGS_DIR_NAME}/${n}`,
  };
  return fs;
}

const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };

describe('recording file names', () => {
  test('F1 names are rec-<13-digit ms>-<8 chars>.wav and match the pattern', () => {
    const name = newRecordingFileName(1764547200123, seq([0.1, 0.5, 0.9]));
    assert.match(name, /^rec-1764547200123-[a-z0-9]{8}\.wav$/);
    assert.ok(isRecordingFileName(name));
  });
  test('F2 different random suffixes give different names in the same millisecond', () => {
    const names = new Set(Array.from({ length: 200 }, () => newRecordingFileName(1764547200123)));
    assert.equal(names.size, 200);
  });
  test('F3 traversal, other folders and non-recording files are refused', () => {
    for (const n of ['../rec-1764547200123-abcdefgh.wav', 'rec-1764547200123-abcdefgh.wav/..', '/rec-1764547200123-abcdefgh.wav', 'ggml-small-q5_1.bin', 'models.json', 'sample.wav', 'rec-1-abcdefgh.wav', 'rec-1764547200123-ABCDEFGH.wav', 'rec-1764547200123-abcdefgh.wav.part', '', '.']) {
      assert.equal(isRecordingFileName(n), false, n);
    }
  });
  test('F4 recordings use their own cache folder, separate from models and samples', () => {
    assert.equal(RECORDINGS_DIR_NAME, 'voice-recordings');
  });
});

describe('saving recordings', () => {
  const pcm = new Uint8Array(32000).map((_, i) => i % 251);
  test('F5 save writes a valid 16 kHz mono 16-bit WAV and confirms it on disk', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs, () => 1764547200123, seq([0.3]));
    const saved = store.save(pcm, FORMAT);
    assert.ok(isRecordingFileName(saved.name));
    assert.equal(saved.bytes, 44 + 32000);
    assert.equal(saved.info.durationMs, 1000);
    assert.equal(saved.uri.endsWith(`/Library/Caches/voice-recordings/${saved.name}`), true);
    const info = parseWav(fs.files.get(saved.name));
    assert.deepEqual([info.sampleRate, info.channels, info.bitsPerSample], [16000, 1, 16]);
    assert.deepEqual(Array.from(fs.files.get(saved.name).subarray(44, 60)), Array.from(pcm.subarray(0, 16)));
  });
  test('F6 an empty recording is refused before anything is written', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs);
    assert.equal(codeOf(() => store.save(new Uint8Array(0), FORMAT)), 'audio-invalid');
    assert.equal(fs.files.size, 0);
  });
  test('F7 a short (failed) write is removed and reported as recording-file-failed', () => {
    const fs = fakeFs();
    fs.shortWrite = true;
    const store = new RecordingStore(fs);
    assert.equal(codeOf(() => store.save(pcm, FORMAT)), 'recording-file-failed');
    assert.equal(fs.files.size, 0);
  });
  test('F8 a write error (disk full) leaves nothing behind', () => {
    const fs = fakeFs();
    fs.write = (n) => { fs.files.set(n, new Uint8Array(3)); throw new Error('ENOSPC'); };
    const store = new RecordingStore(fs);
    assert.equal(codeOf(() => store.save(pcm, FORMAT)), 'recording-file-failed');
    assert.equal(fs.files.size, 0);
  });
  test('F9 name collisions are retried with a new suffix and never overwrite', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs, () => 1764547200123, seq([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9]));
    const first = store.save(pcm, FORMAT);
    const second = store.save(pcm, FORMAT);
    assert.notEqual(first.name, second.name);
    assert.equal(fs.files.size, 2);
  });
});

describe('deleting and cleaning up recordings', () => {
  test('F10 release frees and deletes one recording; unsafe names are refused and nothing is deleted', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs);
    const saved = store.save(new Uint8Array(32000), FORMAT);
    fs.files.set('models.json', new Uint8Array(1));
    assert.equal(codeOf(() => store.release('models.json')), 'recording-file-failed');
    assert.equal(codeOf(() => store.release('../voice-models/ggml-small-q5_1.bin')), 'recording-file-failed');
    assert.equal(store.isInUse(saved.name), true);
    assert.equal(store.release(saved.name), true);
    assert.equal(store.isInUse(saved.name), false);
    assert.equal(store.release(saved.name), false);
    assert.deepEqual([...fs.files.keys()], ['models.json']);
  });
  test('F11 cleanup removes orphaned recordings only, keeps kept names and unrelated files', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs);
    const orphan = (n) => fs.files.set(newRecordingFileName(1764547200000 + n), new Uint8Array(44));
    orphan(1); orphan(2); orphan(3);
    const [a, b, c] = store.list();
    fs.files.set('notes.txt', new Uint8Array(1));
    fs.files.set('rec-123.wav', new Uint8Array(1));
    assert.equal(store.cleanup([b]), 2);
    assert.deepEqual([...fs.files.keys()].sort(), [b, 'notes.txt', 'rec-123.wav'].sort());
    assert.ok(!fs.files.has(a) && !fs.files.has(c));
    assert.equal(store.cleanup(), 1);
    assert.deepEqual(store.list(), []);
  });
  test('F12 cleanup tolerates a purged folder and failing deletes', () => {
    const fs = fakeFs();
    fs.list = () => { throw new Error('no such directory'); };
    assert.equal(new RecordingStore(fs).cleanup(), 0);
    const fs2 = fakeFs();
    fs2.files.set(newRecordingFileName(1764547200000), new Uint8Array(44));
    fs2.remove = () => { throw new Error('EPERM'); };
    assert.equal(new RecordingStore(fs2).cleanup(), 0);
  });
  test('F13 a file a transcription is still reading is never removed by cleanup (closing / re-opening the voice sheet)', () => {
    const fs = fakeFs();
    const store = new RecordingStore(fs);
    const running = store.save(new Uint8Array(32000), FORMAT);
    fs.files.set(newRecordingFileName(1764547200000), new Uint8Array(44)); // orphan from a crash
    assert.equal(store.cleanup(), 1, 'only the orphan is removed');
    assert.ok(fs.files.has(running.name));
    assert.equal(store.cleanup(), 0, 'repeated cleanups (re-opening the voice sheet) still keep it');
    assert.equal(store.release(running.name), true, 'deleted once the native job has settled');
    assert.equal(fs.files.size, 0);
  });
  test('F14 a failed save is not left marked in use', () => {
    const fs = fakeFs();
    fs.shortWrite = true;
    const store = new RecordingStore(fs);
    assert.equal(codeOf(() => store.save(new Uint8Array(32000), FORMAT)), 'recording-file-failed');
    assert.deepEqual(store.list(), []);
    fs.shortWrite = false;
    fs.files.set(newRecordingFileName(1764547200000), new Uint8Array(44));
    assert.equal(store.cleanup(), 1);
  });
});
