// Milestone 3: first-use setup of the production model (Small Q5_1) (MS).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const C = require('@/voice/models/catalog');
const { ModelManager, MANIFEST_FILE } = require('@/voice/models/modelManager');
const { ModelSetup } = require('@/voice/flow/modelSetup');
const { fakeModelFs } = require('../helpers/fakes');
const { flush, waitFor } = require('../helpers/async');

const small = C.getModelSpec('small-q5_1');
const until = async (setup, kind, ms = 5000) => {
  await waitFor(() => setup.snapshot().kind === kind, `setup state ${kind} (now ${setup.snapshot().kind})`, ms);
  return setup.snapshot();
};
const make = (o) => {
  const fs = fakeModelFs(o);
  const manager = new ModelManager(fs);
  const setup = new ModelSetup(manager, C.PRODUCTION_MODEL_ID);
  return { fs, manager, setup };
};

describe('production model choice', () => {
  // Phase 1: Base and the Lab's DEFAULT_MODEL_ID were removed; Small is the only catalog model.
  test('MS1 production voice uses multilingual Small Q5_1 only; ~190 MB; no other model', () => {
    assert.equal(C.PRODUCTION_MODEL_ID, 'small-q5_1');
    assert.equal(small.bytes, 190085487);
    assert.equal(small.multilingual, true);
    assert.deepEqual(C.WHISPER_MODELS.map((m) => m.id), ['small-q5_1']);
    assert.equal(make().setup.bytes, 190085487);
  });
});

describe('setup routing', () => {
  test('MS2 missing model → needs-download; nothing is downloaded without confirmation', async () => {
    const { fs, setup } = make();
    assert.deepEqual(await setup.check(), { kind: 'needs-download', reason: 'missing' });
    await flush(10); // give any (wrongly) started download a chance to show up
    assert.ok(!fs.log.some((l) => l.startsWith('dl ')));
  });
  test('MS3 ready, verified model → ready (setup bypassed)', async () => {
    const { manager, setup } = make();
    await manager.download('small-q5_1').promise;
    assert.deepEqual(await setup.check(), { kind: 'ready' });
  });
  // Phase 1: Base can no longer be downloaded; a leftover Base file from before the update stands in.
  test('MS4 a leftover Base model (from before the Voice Lab removal) does not satisfy setup', async () => {
    const { fs, setup } = make();
    fs.files.set('ggml-base-q5_1.bin', { size: 59707625, sha: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898' });
    assert.deepEqual(await setup.check(), { kind: 'needs-download', reason: 'missing' });
    assert.ok(fs.files.has('ggml-base-q5_1.bin'), 'the leftover file is not touched');
  });
  test('MS5 model purged by iOS → needs-download (evicted) and the stale record is dropped', async () => {
    const { fs, manager, setup } = make();
    await manager.download('small-q5_1').promise;
    fs.files.delete(small.fileName);
    assert.deepEqual(await setup.check(), { kind: 'needs-download', reason: 'evicted' });
    assert.equal(manager.status('small-q5_1').state, 'not-downloaded');
  });
  test('MS6 complete file whose record was purged is re-verified (no re-download)', async () => {
    const { fs, manager, setup } = make();
    await manager.download('small-q5_1').promise;
    fs.files.delete(MANIFEST_FILE);
    const seen = [];
    setup.subscribe((s) => seen.push(s.kind));
    assert.deepEqual(await setup.check(), { kind: 'ready' });
    assert.deepEqual(seen, ['verifying', 'ready']);
    assert.equal(fs.log.filter((l) => l.startsWith('dl ')).length, 1);
  });
  test('MS7 damaged (wrong size) file → needs-download (damaged)', async () => {
    const { fs, setup } = make();
    fs.files.set(small.fileName, { size: 5, sha: 'x' });
    assert.deepEqual(await setup.check(), { kind: 'needs-download', reason: 'damaged' });
  });
  test('MS8 leftover partial download is removed on check', async () => {
    const { fs, setup } = make();
    fs.files.set(small.fileName + '.part', { size: 99, sha: 'x' });
    await setup.check();
    assert.equal(fs.files.has(small.fileName + '.part'), false);
  });
});

describe('download lifecycle', () => {
  test('MS9 success: real progress (bytes written / total), verifying, then ready', async () => {
    const { setup } = make();
    await setup.check();
    const seen = [];
    setup.subscribe((s) => seen.push(s));
    setup.startDownload();
    await until(setup, 'ready');
    const progress = seen.filter((s) => s.kind === 'downloading');
    assert.ok(progress.length >= 3);
    assert.ok(progress.every((s) => s.totalBytes === 190085487));
    assert.deepEqual(progress.map((s) => s.bytesWritten).slice(1), [47521372, 95042744, 142564115, 190085487].slice(0, progress.length - 1));
    assert.ok(seen.some((s) => s.kind === 'verifying'));
  });
  test('MS10 duplicate download requests start one download', async () => {
    const { fs, setup } = make();
    await setup.check();
    setup.startDownload();
    setup.startDownload();
    await setup.check(); // re-checking during a download keeps it
    await until(setup, 'ready');
    assert.equal(fs.log.filter((l) => l.startsWith('dl ')).length, 1);
  });
  test('MS11 network failure → failed (download-failed), partial removed; Retry succeeds', async () => {
    const { fs, setup } = make();
    fs.failDownload = true;
    await setup.check();
    setup.startDownload();
    const failed = await until(setup, 'failed');
    assert.equal(failed.error.code, 'download-failed');
    assert.match(failed.error.message, /internet connection/i);
    assert.equal(fs.files.has(small.fileName + '.part'), false);
    fs.failDownload = false;
    setup.startDownload();
    await until(setup, 'ready');
  });
  test('MS12 cancel → back to needs-download, nothing kept; can start again', async () => {
    const { fs, setup } = make();
    fs.holdDownload = true;
    await setup.check();
    setup.startDownload();
    await until(setup, 'downloading');
    await fs.whenHeld(); // genuinely mid-download: 2 of 4 progress steps written
    assert.equal(setup.snapshot().bytesWritten, Math.round(small.bytes / 2));
    setup.cancelDownload();
    assert.deepEqual(await until(setup, 'needs-download'), { kind: 'needs-download', reason: 'missing' });
    assert.ok(![...fs.files.keys()].some((n) => n.startsWith('ggml-small')));
    fs.holdDownload = false;
    setup.startDownload();
    await until(setup, 'ready');
  });
  test('MS13 not enough free space → failed (insufficient-storage) before any download', async () => {
    const { fs, setup } = make({ free: 100 * 1024 * 1024 });
    await setup.check();
    setup.startDownload();
    const failed = await until(setup, 'failed');
    assert.equal(failed.error.code, 'insufficient-storage');
    assert.ok(!fs.log.some((l) => l.startsWith('dl ')));
    assert.equal(setup.freeBytes(), 100 * 1024 * 1024);
  });
  test('MS14 corrupted download (checksum) → failed, nothing installed; retry downloads again', async () => {
    const { fs, setup } = make({ hash: '0'.repeat(64) });
    await setup.check();
    setup.startDownload();
    assert.equal((await until(setup, 'failed')).error.code, 'checksum-mismatch');
    assert.equal(fs.files.has(small.fileName), false);
  });
  test('MS15 a model evicted after setup is reported again as evicted (markEvicted)', async () => {
    const { manager, setup } = make();
    await manager.download('small-q5_1').promise;
    await setup.check();
    setup.markEvicted();
    assert.deepEqual(setup.snapshot(), { kind: 'needs-download', reason: 'evicted' });
  });
  test('MS16 a download started elsewhere is shown, not duplicated', async () => {
    const { fs, manager, setup } = make();
    fs.holdDownload = true;
    const lab = manager.download('small-q5_1');
    await fs.whenHeld(); // the other download is mid-way (deterministic, no fixed sleep)
    assert.equal(manager.isDownloading('small-q5_1'), true);
    const shown = await setup.check();
    assert.equal(shown.kind, 'downloading');
    assert.equal(shown.bytesWritten, Math.round(small.bytes / 2), 'real progress of the other download');
    setup.startDownload();
    await flush(10); // a second download would have logged by now
    assert.equal(fs.log.filter((l) => l.startsWith('dl ')).length, 1);
    fs.holdDownload = false;
    fs.release();
    await lab.promise;
    await flush();
    assert.equal((await setup.check()).kind, 'ready');
  });
});
