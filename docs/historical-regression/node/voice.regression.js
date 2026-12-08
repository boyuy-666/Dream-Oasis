// Loads real TS sources (with the @/ alias) and tests the Edit Dream data logic.
const fs = require('fs'), path = require('path'), Module = require('module');
const root = process.cwd(), ts = require(root + '/node_modules/typescript');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req.startsWith('@/')) {
    const base = path.join(root, 'src', req.slice(2));
    for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return base + ext;
  }
  return origResolve.call(this, req, parent, ...rest);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, file) => {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  m._compile(out, file);
};
const C = require(root + '/src/voice/models/catalog.ts');
const { ModelManager, MANIFEST_FILE, partName, requiredFreeBytes, parseManifest, isSafeModelFileName } = require(root + '/src/voice/models/modelManager.ts');
const { VoiceError, toVoiceError, VOICE_ERROR_MESSAGES } = require(root + '/src/voice/errors.ts');
const { isLocalFileUri } = require(root + '/src/voice/engine/types.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = async (p) => { try { await p; return 'resolved'; } catch (e) { return e instanceof VoiceError ? e.code : 'non-voice:' + e; } };

function fakeFs(o = {}) {
  const files = new Map(); const log = [];
  const fs = { files, log, free: o.free ?? 10e9, hash: o.hash, downloadBytes: o.downloadBytes, failDownload: false, delayMs: 5, renameFails: false,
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
          onProgress(Math.round(spec.bytes * i / 4), spec.bytes);
        }
        files.set(name, { size: fs.downloadBytes ?? spec.bytes, sha: fs.hash ?? spec.sha256 });
        if (fs.purgeAfterWrite) files.delete(name);
      })();
      return { promise, cancel: () => { cancelled = true; } };
    } };
  return fs;
}

(async () => {
  const base = C.getModelSpec('base-q5_1'); const small = C.getModelSpec('small-q5_1');
  // ---------- catalog ----------
  ok(C.catalogProblems().length === 0, 'K1 catalog passes structural checks ' + JSON.stringify(C.catalogProblems()));
  ok(base.bytes === 59707625 && base.sha256 === '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898', 'K2 base-q5_1 = verified size and SHA-256');
  ok(small.bytes === 190085487 && small.sha256 === 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb', 'K3 small-q5_1 = verified size and SHA-256');
  ok(C.modelUrl(base) === 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin', 'K4 URL pinned to the immutable revision');
  ok(C.DEFAULT_MODEL_ID === 'base-q5_1', 'K5 default model is base-q5_1');
  ok(C.catalogProblems([{ ...base, sha256: 'abc' }]).length > 0 && C.catalogProblems([{ ...base, fileName: 'ggml-base.en.bin' }]).length > 0, 'K6 bad hash / English-only file are flagged');
  let threw = null; try { C.getModelSpec('large'); } catch (e) { threw = e; } ok(threw instanceof VoiceError && threw.code === 'model-unknown', 'K7 unknown model -> model-unknown');

  // ---------- local-only guard + errors ----------
  ok(isLocalFileUri('file:///var/mobile/x.bin') && isLocalFileUri('/var/mobile/x.wav'), 'L1 local files accepted');
  ok(!isLocalFileUri('https://huggingface.co/x.bin') && !isLocalFileUri('http://192.168.1.2:8081/assets/a.wav') && !isLocalFileUri('data:audio/wav;base64,AA') && !isLocalFileUri('file://') && !isLocalFileUri('//host/x'), 'L2 remote, data and empty URIs refused');
  ok(toVoiceError(new Error('boom'), 'download-failed').code === 'download-failed' && toVoiceError(new VoiceError('size-mismatch'), 'download-failed').code === 'size-mismatch', 'L3 errors normalised, existing codes kept');
  ok(Object.keys(VOICE_ERROR_MESSAGES).length === 20 && /internet connection/.test(VOICE_ERROR_MESSAGES['model-evicted']) && /by hand/.test(VOICE_ERROR_MESSAGES['download-failed']), 'L4 every error code has a message; offline/eviction messages mention internet and manual writing');

  // ---------- manager: happy path ----------
  let fs = fakeFs(); let m = new ModelManager(fs, () => new Date('2026-11-30T12:00:00Z'));
  ok(m.status('base-q5_1').state === 'not-downloaded', 'M1 starts not downloaded');
  const states = [];
  let dl = m.download('base-q5_1', (s) => states.push(s.state));
  ok(m.isDownloading('base-q5_1') && m.status('base-q5_1').state === 'downloading', 'M2 status reports downloading while active');
  let threw2 = null; try { m.download('base-q5_1'); } catch (e) { threw2 = e; } ok(threw2 && threw2.code === 'download-in-progress', 'M3 a second concurrent download is refused');
  const ready = await dl.promise;
  ok(ready.state === 'ready' && ready.uri === 'file:///docs/voice-models/ggml-base-q5_1.bin' && ready.verifiedAt === '2026-11-30T12:00:00.000Z', 'M4 verified model is ready at a local file URI');
  ok(states.includes('downloading') && states.includes('verifying') && states.at(-1) === 'verifying', 'M5 progress then verifying reported');
  ok(fs.log.some((l) => l.startsWith('dl https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c')) && fs.log.includes('mv ggml-base-q5_1.bin.part ggml-base-q5_1.bin'), 'M6 downloads the pinned URL to .part, then renames into place');
  ok(!fs.exists(partName(base)) && parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'].sha256 === base.sha256, 'M7 no .part left; manifest records the verified hash');
  ok(m.prepareForLoad('base-q5_1') === ready.uri, 'M8 prepareForLoad returns the verified local file');
  ok((await m.download('base-q5_1').promise).state === 'ready' && fs.log.filter((l) => l.startsWith('dl ')).length === 1, 'M9 downloading a ready model does not download again');

  // ---------- integrity failures ----------
  fs = fakeFs({ hash: 'f'.repeat(64) }); m = new ModelManager(fs);
  ok(await code(m.download('base-q5_1').promise) === 'checksum-mismatch' && !fs.exists(partName(base)) && !fs.exists(base.fileName), 'I1 wrong SHA-256: rejected, partial removed, nothing installed');
  ok(m.status('base-q5_1').state === 'not-downloaded' && !m.isDownloading('base-q5_1'), 'I2 back to not-downloaded after failure');
  fs = fakeFs({ downloadBytes: 1234 }); m = new ModelManager(fs);
  ok(await code(m.download('base-q5_1').promise) === 'size-mismatch' && !fs.exists(partName(base)), 'I3 wrong size: rejected before hashing, partial removed');
  fs = fakeFs(); fs.failDownload = true; m = new ModelManager(fs);
  ok(await code(m.download('base-q5_1').promise) === 'download-failed' && !fs.exists(partName(base)), 'I4 network failure: download-failed, partial removed');
  fs = fakeFs({ free: requiredFreeBytes(base.bytes) - 1 }); m = new ModelManager(fs);
  ok(await code(m.download('base-q5_1').promise) === 'insufficient-storage' && !fs.log.some((l) => l.startsWith('dl ')), 'I5 not enough space: refused before downloading');
  ok(requiredFreeBytes(base.bytes) === base.bytes + 64 * 1024 * 1024 && requiredFreeBytes(small.bytes) === small.bytes + 64 * 1024 * 1024, 'I6 free-space rule: model + 64 MiB headroom');

  // ---------- cancellation + interruption ----------
  fs = fakeFs(); fs.delayMs = 20; m = new ModelManager(fs);
  dl = m.download('small-q5_1'); await sleep(30); dl.cancel();
  ok(await code(dl.promise) === 'download-cancelled' && !fs.exists(partName(small)) && m.status('small-q5_1').state === 'not-downloaded', 'C1 cancel mid-download: cancelled, partial removed');
  fs = fakeFs(); m = new ModelManager(fs);
  fs.files.set(partName(base), { size: 999, sha: 'x' });
  ok(m.status('base-q5_1').state === 'not-downloaded' && m.reconcile('base-q5_1').removedPartial && !fs.exists(partName(base)), 'C2 leftover .part from a killed app is never loaded and is cleaned up');
  fs.files.set(partName(base), { size: 999, sha: 'x' });
  await m.download('base-q5_1').promise;
  ok(m.status('base-q5_1').state === 'ready', 'C3 a fresh download replaces a stale partial file');

  // ---------- untrusted files ----------
  fs = fakeFs(); m = new ModelManager(fs);
  fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 });
  ok(m.status('base-q5_1').state === 'untrusted' && m.status('base-q5_1').reason === 'unverified', 'U1 a file without a verified manifest entry is untrusted');
  let t = null; try { m.prepareForLoad('base-q5_1'); } catch (e) { t = e; } ok(t && t.code === 'model-corrupt', 'U2 untrusted model cannot be loaded');
  ok((await m.verify('base-q5_1')).state === 'ready', 'U3 verify() re-hashes and trusts a matching file');
  fs.files.set(base.fileName, { size: base.bytes - 1, sha: base.sha256 });
  ok(m.status('base-q5_1').reason === 'size', 'U4 truncated file is untrusted (size)');
  fs.files.set(base.fileName, { size: base.bytes, sha: '0'.repeat(64) });
  ok(await code(m.verify('base-q5_1')) === 'model-corrupt' && !fs.exists(base.fileName) && m.status('base-q5_1').state === 'not-downloaded', 'U5 corrupted file fails verify, is deleted');
  fs.writeText(MANIFEST_FILE, '{not json'); ok(Object.keys(parseManifest(fs.readText(MANIFEST_FILE))).length === 0, 'U6 corrupt manifest trusts nothing');
  fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 });
  fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'base-q5_1': { fileName: base.fileName, bytes: base.bytes, sha256: base.sha256, revision: 'deadbeef', verifiedAt: 'x' } } }));
  ok(m.status('base-q5_1').reason === 'revision', 'U7 a file verified for another revision is untrusted');
  const untrustedDl = await m.download('base-q5_1').promise;
  ok(untrustedDl.state === 'ready' && untrustedDl.revision === C.WHISPER_MODEL_REVISION, 'U8 downloading over an untrusted file replaces it with a verified one');

  // ---------- delete ----------
  m.remove('base-q5_1');
  ok(!fs.exists(base.fileName) && m.status('base-q5_1').state === 'not-downloaded' && !parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'], 'D1 delete removes file and manifest entry');
  ok((await m.download('base-q5_1').promise).state === 'ready', 'D2 re-download after delete works');
  fs = fakeFs(); fs.delayMs = 20; m = new ModelManager(fs); dl = m.download('base-q5_1'); await sleep(25); m.remove('base-q5_1');
  ok(await code(dl.promise) === 'download-cancelled' && !fs.exists(partName(base)), 'D3 delete during download cancels it and leaves nothing');

  // ---------- cache eviction (iOS purges Library/Caches) ----------
  const thrown = (fn) => { try { fn(); return null; } catch (e) { return e.code || String(e); } };
  fs = fakeFs(); m = new ModelManager(fs); await m.download('base-q5_1').promise;
  fs.files.delete(base.fileName);                                   // iOS purges the model file only
  ok(m.status('base-q5_1').state === 'evicted', 'E1 purged model file with a surviving record reports evicted (not ready)');
  ok(thrown(() => m.prepareForLoad('base-q5_1')) === 'model-evicted', 'E2 load is refused with model-evicted (re-download prompt)');
  ok(m.status('base-q5_1').state === 'not-downloaded' && !parseManifest(fs.readText(MANIFEST_FILE))['base-q5_1'], 'E3 the stale record is dropped after eviction is detected');
  ok((await m.download('base-q5_1').promise).state === 'ready', 'E4 re-download after eviction works');

  fs.files.clear();                                                 // whole folder purged
  ok(m.status('base-q5_1').state === 'not-downloaded' && thrown(() => m.prepareForLoad('base-q5_1')) === 'model-missing', 'E5 whole folder purged: not downloaded, load refused, no crash');
  ok((await m.download('base-q5_1').promise).state === 'ready' && fs.log.filter((l) => l === 'ensureDir').length >= 2, 'E6 download recreates the folder after a purge');

  fs.files.delete(MANIFEST_FILE);                                   // manifest purged, model kept
  ok(m.status('base-q5_1').state === 'untrusted' && m.status('base-q5_1').reason === 'unverified', 'E7 purged manifest: file is untrusted until re-verified');
  ok(thrown(() => m.prepareForLoad('base-q5_1')) === 'model-corrupt', 'E8 unverified file is never loaded');
  ok((await m.verify('base-q5_1')).state === 'ready', 'E9 verify re-hashes and restores the record without re-downloading');

  const uri1 = m.prepareForLoad('base-q5_1'); fs.files.delete(base.fileName);
  ok(uri1 && thrown(() => m.prepareForLoad('base-q5_1')) === 'model-evicted', 'E10 every prepareForLoad re-reads the disk (no remembered status)');
  ok(await code(m.verify('base-q5_1')) === 'model-missing', 'E11 verify after eviction (record already dropped) reports model-missing cleanly');

  fs = fakeFs(); fs.purgeAfterWrite = true; m = new ModelManager(fs);
  const purged = await code(m.download('small-q5_1').promise);       // finished .part purged before verification
  ok(purged === 'size-mismatch' && m.status('small-q5_1').state === 'not-downloaded' && !fs.exists(small.fileName), 'E12 finished partial file purged before verification: fails cleanly (size-mismatch), nothing installed');

  fs = fakeFs(); m = new ModelManager(fs); await m.download('base-q5_1').promise;
  fs.files.delete(base.fileName);
  const r = m.reconcile('base-q5_1');
  ok(r.droppedStaleRecord && !r.removedPartial && m.status('base-q5_1').state === 'not-downloaded', 'E13 reconcile on open drops the record of a purged model');
  ok(await code(m.verify('base-q5_1')) === 'model-missing', 'E14 verify of a model with no file and no record: model-missing');

  // ---------- inconsistent model metadata ----------
  const put = (entry) => { fs.files.set(base.fileName, { size: base.bytes, sha: base.sha256 }); fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'base-q5_1': { fileName: base.fileName, bytes: base.bytes, sha256: base.sha256, revision: C.WHISPER_MODEL_REVISION, verifiedAt: 'x', ...entry } } })); };
  fs = fakeFs(); m = new ModelManager(fs);
  put({ sha256: 'a'.repeat(64) }); ok(m.status('base-q5_1').reason === 'unverified', 'X1 record with a different SHA-256 than the catalog: untrusted');
  put({ bytes: 1 }); ok(m.status('base-q5_1').reason === 'unverified', 'X2 record with a different size: untrusted');
  put({ fileName: 'ggml-other.bin' }); ok(m.status('base-q5_1').reason === 'unverified', 'X3 record for another file name: untrusted');
  put({ bytes: 'many' }); ok(m.status('base-q5_1').reason === 'unverified', 'X4 record with a wrong field type: ignored');
  for (const bad of ['{"version":2,"models":{}}', '[]', 'null', '{"version":1,"models":"x"}', '']) { fs.writeText(MANIFEST_FILE, bad); if (m.status('base-q5_1').state !== 'untrusted') ok(false, 'X5 ' + bad); }
  ok(true, 'X5 wrong version / non-object / empty manifests trust nothing');
  fs.writeText(MANIFEST_FILE, JSON.stringify({ version: 1, models: { 'small-q5_1': { fileName: small.fileName, bytes: small.bytes, sha256: small.sha256, revision: C.WHISPER_MODEL_REVISION, verifiedAt: 'x' } } }));
  ok(m.status('small-q5_1').state === 'evicted' && m.status('base-q5_1').reason === 'unverified', 'X6 record for one model never vouches for another');

  // ---------- deletion stays inside the voice-models folder ----------
  fs = fakeFs(); m = new ModelManager(fs); await m.download('base-q5_1').promise; await m.download('small-q5_1').promise;
  fs.files.set('notes.txt', { size: 3, sha: 'x' });
  m.remove('base-q5_1');
  ok(fs.exists(small.fileName) && fs.exists('notes.txt') && m.status('small-q5_1').state === 'ready', 'R1 deleting one model leaves the other model and unrelated files untouched');
  fs.files.clear(); ok(thrown(() => m.remove('small-q5_1')) === null, 'R2 deleting after the folder was purged does not throw');
  ok(['ggml-base-q5_1.bin', 'models.json', 'ggml-small-q5_1.bin.part'].every(isSafeModelFileName), 'R3 model, manifest and partial names are allowed');
  ok(!['../ggml-base-q5_1.bin', 'a/b.bin', '', '.', '..', '.hidden', 'x/../y', '/etc/passwd', 'a\b'].some(isSafeModelFileName), 'R4 paths, traversal and hidden names are refused');
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
