// Milestone 1 checks (K, L, M, I, C, U, D, E, X, R): catalog, local-only guard, errors and the
// model manager (download, verification, cancellation, eviction, metadata, deletion scope).
require('./register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const C = require('@/voice/models/catalog');
const { ModelManager, MANIFEST_FILE, partName, requiredFreeBytes, parseManifest, isSafeModelFileName } = require('@/voice/models/modelManager');
const { VoiceError, toVoiceError, VOICE_ERROR_MESSAGES } = require('@/voice/errors');
const { isLocalFileUri } = require('@/voice/engine/types');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Resolves to 'resolved' or the VoiceError code a promise rejected with. */
const code = async (p) => {
  try { await p; return 'resolved'; } catch (e) { return e instanceof VoiceError ? e.code : 'non-voice:' + e; }
};
/** The VoiceError code a synchronous call throws, or null. */
const thrown = (fn) => {
  try { fn(); return null; } catch (e) { return e.code || String(e); }
};

const base = C.getModelSpec('base-q5_1');
const small = C.getModelSpec('small-q5_1');

/** In-memory ModelFileSystem with scripted downloads (sizes/hashes, failures, purges, delays). */
function fakeFs(o = {}) {
  const files = new Map();
  const log = [];
  const fs = {
    files, log, free: o.free ?? 10e9, hash: o.hash, downloadBytes: o.downloadBytes, failDownload: false, delayMs: 5, renameFails: false, purgeAfterWrite: false,
    ensureDir() { log.push('ensureDir'); },
    exists: (n) => files.has(n),
    size: (n) => (files.has(n) ? files.get(n).size : null),
    remove(n) { files.delete(n); log.push('rm ' + n); },
    async rename(a, b) { if (fs.renameFails) throw new Error('rename'); files.set(b, files.get(a)); files.delete(a); log.push(`mv ${a} ${b}`); },
    async sha256(n) { return files.get(n).sha; },
    readText: (n) => (files.has(n) ? files.get(n).text : null),
    writeText(n, t) { files.set(n, { text: t, size: t.length }); },
    availableBytes: () => fs.free,
    uri: (n) => 'file:///docs/voice-models/' + n,
    download(url, name, onProgress) {
      log.push('dl ' + url);
      let cancelled = false;
      const promise = (async () => {
        const spec = C.WHISPER_MODELS.find((m) => url.endsWith(m.fileName));
        files.set(name, { size: 1, sha: 'x' });
        for (let i = 1; i <= 4; i++) {
          await sleep(fs.delayMs);
          if (cancelled) throw new Error('cancelled by user');
          if (fs.failDownload && i === 2) throw new Error('network lost');
          onProgress(Math.round((spec.bytes * i) / 4), spec.bytes);
        }
        files.set(name, { size: fs.downloadBytes ?? spec.bytes, sha: fs.hash ?? spec.sha256 });
        if (fs.purgeAfterWrite) files.delete(name);
      })();
      return { promise, cancel: () => { cancelled = true; } };
    },
  };
  return fs;
}

describe('catalog', () => {
  test('K1 catalog passes structural checks', () => assert.deepEqual(C.catalogProblems(), []));
  test('K2 base-q5_1 = verified size and SHA-256', () => {
    assert.equal(base.bytes, 59707625);
    assert.equal(base.sha256, '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898');
  });
  test('K3 small-q5_1 = verified size and SHA-256', () => {
    assert.equal(small.bytes, 190085487);
    assert.equal(small.sha256, 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb');
  });
  test('K4 URL pinned to the immutable revision', () => {
    assert.equal(C.modelUrl(base), 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin');
  });
  test('K5 default model is base-q5_1', () => assert.equal(C.DEFAULT_MODEL_ID, 'base-q5_1'));
  test('K6 bad hash / English-only file are flagged', () => {
    assert.ok(C.catalogProblems([{ ...base, sha256: 'abc' }]).length > 0);
    assert.ok(C.catalogProblems([{ ...base, fileName: 'ggml-base.en.bin' }]).length > 0);
  });
  test('K7 unknown model -> model-unknown', () => assert.equal(thrown(() => C.getModelSpec('large')), 'model-unknown'));
});

describe('local-only guard and errors', () => {
  test('L1 local files accepted', () => {
    assert.ok(isLocalFileUri('file:///var/mobile/x.bin'));
    assert.ok(isLocalFileUri('/var/mobile/x.wav'));
  });
  test('L2 remote, data and empty URIs refused', () => {
    for (const uri of ['https://huggingface.co/x.bin', 'http://192.168.1.2:8081/assets/a.wav', 'data:audio/wav;base64,AA', 'file://', '//host/x']) {
      assert.equal(isLocalFileUri(uri), false, uri);
    }
  });
  test('L3 errors normalised, existing codes kept', () => {
    assert.equal(toVoiceError(new Error('boom'), 'download-failed').code, 'download-failed');
    assert.equal(toVoiceError(new VoiceError('size-mismatch'), 'download-failed').code, 'size-mismatch');
  });
  test('L4 every error code has a message; offline/eviction messages mention internet and manual writing', () => {
    for (const [codeName, message] of Object.entries(VOICE_ERROR_MESSAGES)) assert.ok(message.length > 10, codeName);
    assert.match(VOICE_ERROR_MESSAGES['model-evicted'], /internet connection/);
    assert.match(VOICE_ERROR_MESSAGES['download-failed'], /by hand/);
  });
});

describe('model manager: happy path', () => {
  const fs = fakeFs();
  const m = new ModelManager(fs, () => new Date('2026-11-30T12:00:00Z'));
  const states = [];
  let dl;
  let ready;
  test('M1 starts not downloaded', () => assert.equal(m.status('base-q5_1').state, 'not-downloaded'));
  test('M2 status reports downloading while active', () => {
    dl = m.download('base-q5_1', (s) => states.push(s.state));
    assert.ok(m.isDownloading('base-q5_1'));
    assert.equal(m.status('base-q5_1').state, 'downloading');
  });
  test('M3 a second concurrent download is refused', () => assert.equal(thrown(() => m.download('base-q5_1')), 'download-in-progress'));
  test('M4 verified model is ready at a local file URI', async () => {
    ready = await dl.promise;
    assert.equal(ready.state, 'ready');
    assert.equal(ready.uri, 'file:///docs/voice-models/ggml-base-q5_1.bin');
    assert.equal(ready.verifiedAt, '2026-11-30T12:00:00.000Z');
  });
  test('M5 progress then verifying reported', () => {
    assert.ok(states.includes('downloading') && states.includes('verifying'));
    assert.equal(states.at(-1), 'verifying');
  });
  test('M6 downloads the pinned URL to .part, then renames into place', () => {
    assert.ok(fs.log.some((l) => l.startsWith('dl https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c')));
    assert.ok(fs.log.includes('mv ggml-base-q5_1.bin.part ggml-base-q5_1.bin'));
  });
  test('M7 no .part left; manifest records the verified hash', () => {
    assert.equal(fs.exists(partName(base)), false);
    assert.equal(parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'].sha256, base.sha256);
  });
  test('M8 prepareForLoad returns the verified local file', () => assert.equal(m.prepareForLoad('base-q5_1'), ready.uri));
  test('M9 downloading a ready model does not download again', async () => {
    assert.equal((await m.download('base-q5_1').promise).state, 'ready');
    assert.equal(fs.log.filter((l) => l.startsWith('dl ')).length, 1);
  });
});

describe('model manager: integrity failures', () => {
  test('I1 wrong SHA-256: rejected, partial removed, nothing installed', async () => {
    const fs = fakeFs({ hash: 'f'.repeat(64) });
    const m = new ModelManager(fs);
    assert.equal(await code(m.download('base-q5_1').promise), 'checksum-mismatch');
    assert.ok(!fs.exists(partName(base)) && !fs.exists(base.fileName));
  });
  test('I2 back to not-downloaded after failure', async () => {
    const m = new ModelManager(fakeFs({ hash: '0'.repeat(64) }));
    await code(m.download('base-q5_1').promise);
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
    assert.equal(m.isDownloading('base-q5_1'), false);
  });
  test('I3 wrong size: rejected before hashing, partial removed', async () => {
    const fs = fakeFs({ downloadBytes: 1234 });
    const m = new ModelManager(fs);
    assert.equal(await code(m.download('base-q5_1').promise), 'size-mismatch');
    assert.equal(fs.exists(partName(base)), false);
  });
  test('I4 network failure: download-failed, partial removed', async () => {
    const fs = fakeFs();
    fs.failDownload = true;
    const m = new ModelManager(fs);
    assert.equal(await code(m.download('base-q5_1').promise), 'download-failed');
    assert.equal(fs.exists(partName(base)), false);
  });
  test('I5 not enough space: refused before downloading', async () => {
    const fs = fakeFs({ free: requiredFreeBytes(base.bytes) - 1 });
    const m = new ModelManager(fs);
    assert.equal(await code(m.download('base-q5_1').promise), 'insufficient-storage');
    assert.ok(!fs.log.some((l) => l.startsWith('dl ')));
  });
  test('I6 free-space rule: model + 64 MiB headroom', () => {
    assert.equal(requiredFreeBytes(base.bytes), base.bytes + 64 * 1024 * 1024);
    assert.equal(requiredFreeBytes(small.bytes), small.bytes + 64 * 1024 * 1024);
  });
});

describe('model manager: cancellation and interruption', () => {
  test('C1 cancel mid-download: cancelled, partial removed', async () => {
    const fs = fakeFs();
    fs.delayMs = 20;
    const m = new ModelManager(fs);
    const dl = m.download('small-q5_1');
    await sleep(30);
    dl.cancel();
    assert.equal(await code(dl.promise), 'download-cancelled');
    assert.equal(fs.exists(partName(small)), false);
    assert.equal(m.status('small-q5_1').state, 'not-downloaded');
  });
  const fs = fakeFs();
  const m = new ModelManager(fs);
  test('C2 leftover .part from a killed app is never loaded and is cleaned up', () => {
    fs.files.set(partName(base), { size: 999, sha: 'x' });
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
    assert.ok(m.reconcile('base-q5_1').removedPartial);
    assert.equal(fs.exists(partName(base)), false);
  });
  test('C3 a fresh download replaces a stale partial file', async () => {
    fs.files.set(partName(base), { size: 999, sha: 'x' });
    await m.download('base-q5_1').promise;
    assert.equal(m.status('base-q5_1').state, 'ready');
  });
});

describe('model manager: untrusted files', () => {
  const fs = fakeFs();
  const m = new ModelManager(fs);
  test('U1 a file without a verified manifest entry is untrusted', () => {
    fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 });
    assert.equal(m.status('base-q5_1').state, 'untrusted');
    assert.equal(m.status('base-q5_1').reason, 'unverified');
  });
  test('U2 untrusted model cannot be loaded', () => assert.equal(thrown(() => m.prepareForLoad('base-q5_1')), 'model-corrupt'));
  test('U3 verify() re-hashes and trusts a matching file', async () => assert.equal((await m.verify('base-q5_1')).state, 'ready'));
  test('U4 truncated file is untrusted (size)', () => {
    fs.files.set(base.fileName, { size: base.bytes - 1, sha: base.sha256 });
    assert.equal(m.status('base-q5_1').reason, 'size');
  });
  test('U5 corrupted file fails verify, is deleted', async () => {
    fs.files.set(base.fileName, { size: base.bytes, sha: '0'.repeat(64) });
    assert.equal(await code(m.verify('base-q5_1')), 'model-corrupt');
    assert.equal(fs.exists(base.fileName), false);
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
  });
  test('U6 corrupt manifest trusts nothing', () => {
    fs.writeText(MANIFEST_FILE, '{not json');
    assert.equal(Object.keys(parseManifest(fs.readText(MANIFEST_FILE))).length, 0);
  });
  test('U7 a file verified for another revision is untrusted', () => {
    fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 });
    fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'base-q5_1': { fileName: base.fileName, bytes: base.bytes, sha256: base.sha256, revision: 'deadbeef', verifiedAt: 'x' } } }));
    assert.equal(m.status('base-q5_1').reason, 'revision');
  });
  test('U8 downloading over an untrusted file replaces it with a verified one', async () => {
    const r = await m.download('base-q5_1').promise;
    assert.equal(r.state, 'ready');
    assert.equal(r.revision, C.WHISPER_MODEL_REVISION);
  });
  test('D1 delete removes file and manifest entry', () => {
    m.remove('base-q5_1');
    assert.equal(fs.exists(base.fileName), false);
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
    assert.equal(parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'], undefined);
  });
  test('D2 re-download after delete works', async () => assert.equal((await m.download('base-q5_1').promise).state, 'ready'));
  test('D3 delete during download cancels it and leaves nothing', async () => {
    const fs2 = fakeFs();
    fs2.delayMs = 20;
    const m2 = new ModelManager(fs2);
    const dl = m2.download('base-q5_1');
    await sleep(25);
    m2.remove('base-q5_1');
    assert.equal(await code(dl.promise), 'download-cancelled');
    assert.equal(fs2.exists(partName(base)), false);
  });
});

describe('model manager: cache eviction (iOS purges Library/Caches)', () => {
  const fs = fakeFs();
  const m = new ModelManager(fs);
  test('E1 purged model file with a surviving record reports evicted (not ready)', async () => {
    await m.download('base-q5_1').promise;
    fs.files.delete(base.fileName);
    assert.equal(m.status('base-q5_1').state, 'evicted');
  });
  test('E2 load is refused with model-evicted (re-download prompt)', () => assert.equal(thrown(() => m.prepareForLoad('base-q5_1')), 'model-evicted'));
  test('E3 the stale record is dropped after eviction is detected', () => {
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
    assert.equal(parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'], undefined);
  });
  test('E4 re-download after eviction works', async () => assert.equal((await m.download('base-q5_1').promise).state, 'ready'));
  test('E5 whole folder purged: not downloaded, load refused, no crash', () => {
    fs.files.clear();
    assert.equal(m.status('base-q5_1').state, 'not-downloaded');
    assert.equal(thrown(() => m.prepareForLoad('base-q5_1')), 'model-missing');
  });
  test('E6 download recreates the folder after a purge', async () => {
    assert.equal((await m.download('base-q5_1').promise).state, 'ready');
    assert.ok(fs.log.filter((l) => l === 'ensureDir').length >= 2);
  });
  test('E7 purged manifest: file is untrusted until re-verified', () => {
    fs.files.delete(MANIFEST_FILE);
    assert.equal(m.status('base-q5_1').state, 'untrusted');
    assert.equal(m.status('base-q5_1').reason, 'unverified');
  });
  test('E8 unverified file is never loaded', () => assert.equal(thrown(() => m.prepareForLoad('base-q5_1')), 'model-corrupt'));
  test('E9 verify re-hashes and restores the record without re-downloading', async () => assert.equal((await m.verify('base-q5_1')).state, 'ready'));
  test('E10 every prepareForLoad re-reads the disk (no remembered status)', () => {
    assert.ok(m.prepareForLoad('base-q5_1'));
    fs.files.delete(base.fileName);
    assert.equal(thrown(() => m.prepareForLoad('base-q5_1')), 'model-evicted');
  });
  test('E11 verify after eviction (record already dropped) reports model-missing cleanly', async () => assert.equal(await code(m.verify('base-q5_1')), 'model-missing'));
  test('E12 finished partial file purged before verification: fails cleanly (size-mismatch), nothing installed', async () => {
    const fs2 = fakeFs();
    fs2.purgeAfterWrite = true;
    const m2 = new ModelManager(fs2);
    assert.equal(await code(m2.download('small-q5_1').promise), 'size-mismatch');
    assert.equal(m2.status('small-q5_1').state, 'not-downloaded');
    assert.equal(fs2.exists(small.fileName), false);
  });
  test('E13 reconcile on open drops the record of a purged model', async () => {
    const fs2 = fakeFs();
    const m2 = new ModelManager(fs2);
    await m2.download('base-q5_1').promise;
    fs2.files.delete(base.fileName);
    const r = m2.reconcile('base-q5_1');
    assert.ok(r.droppedStaleRecord && !r.removedPartial);
    assert.equal(m2.status('base-q5_1').state, 'not-downloaded');
  });
  test('E14 verify of a model with no file and no record: model-missing', async () => {
    const m2 = new ModelManager(fakeFs());
    assert.equal(await code(m2.verify('base-q5_1')), 'model-missing');
  });
});

describe('model manager: inconsistent metadata', () => {
  const fs = fakeFs();
  const m = new ModelManager(fs);
  const put = (entry) => {
    fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 });
    fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'base-q5_1': { fileName: base.fileName, bytes: base.bytes, sha256: base.sha256, revision: C.WHISPER_MODEL_REVISION, verifiedAt: 'x', ...entry } } }));
  };
  test('X1 record with a different SHA-256 than the catalog: untrusted', () => { put({ sha256: 'a'.repeat(64) }); assert.equal(m.status('base-q5_1').reason, 'unverified'); });
  test('X2 record with a different size: untrusted', () => { put({ bytes: 1 }); assert.equal(m.status('base-q5_1').reason, 'unverified'); });
  test('X3 record for another file name: untrusted', () => { put({ fileName: 'ggml-other.bin' }); assert.equal(m.status('base-q5_1').reason, 'unverified'); });
  test('X4 record with a wrong field type: ignored', () => { put({ bytes: 'many' }); assert.equal(m.status('base-q5_1').reason, 'unverified'); });
  test('X5 wrong version / non-object / empty manifests trust nothing', () => {
    for (const bad of ['{"version":2,"models":{}}', '[]', 'null', '{"version":1,"models":"x"}', '']) {
      fs.writeText(MANIFEST_FILE, bad);
      assert.equal(m.status('base-q5_1').state, 'untrusted', bad);
    }
  });
  test('X6 record for one model never vouches for another', () => {
    fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'small-q5_1': { fileName: small.fileName, bytes: small.bytes, sha256: small.sha256, revision: C.WHISPER_MODEL_REVISION, verifiedAt: 'x' } } }));
    assert.equal(m.status('small-q5_1').state, 'evicted');
    assert.equal(m.status('base-q5_1').reason, 'unverified');
  });
});

describe('model manager: deletion stays inside voice-models', () => {
  const fs = fakeFs();
  const m = new ModelManager(fs);
  test('R1 deleting one model leaves the other model and unrelated files untouched', async () => {
    await m.download('base-q5_1').promise;
    await m.download('small-q5_1').promise;
    fs.files.set('notes.txt', { size: 3, sha: 'x' });
    m.remove('base-q5_1');
    assert.ok(fs.exists(small.fileName) && fs.exists('notes.txt'));
    assert.equal(m.status('small-q5_1').state, 'ready');
  });
  test('R2 deleting after the folder was purged does not throw', () => {
    fs.files.clear();
    assert.equal(thrown(() => m.remove('small-q5_1')), null);
  });
  test('R3 model, manifest and partial names are allowed', () => {
    for (const n of ['ggml-base-q5_1.bin', 'models.json', 'ggml-small-q5_1.bin.part']) assert.ok(isSafeModelFileName(n), n);
  });
  test('R4 paths, traversal and hidden names are refused', () => {
    for (const n of ['../ggml-base-q5_1.bin', 'a/b.bin', '', '.', '..', '.hidden', 'x/../y', '/etc/passwd', 'a\\b']) assert.equal(isSafeModelFileName(n), false, n);
  });
});
