// Phase 3.0.3: tests for the shared test helpers themselves (HA async, HS storage, HE errors,
// HI isolation). They pin the behaviour other suites rely on — in particular the event-loop turn
// counts of nextTurn() and flush(), and the deterministic fault injection of controllableStorage.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { sleep, nextTurn, flush, waitFor, gate } = require('./async');
const { memoryStorage, controllableStorage } = require('./storage');
const { syncErrorCode } = require('./errors');

/** Counts event-loop turns: increments once per check phase until stopped. */
function turnCounter() {
  const c = { turns: 0, stopped: false };
  const tick = () => { if (c.stopped) return; c.turns += 1; setImmediate(tick); };
  setImmediate(tick);
  return c;
}

describe('async helpers', () => {
  test('HA1 nextTurn() waits exactly one event-loop turn; flush() three by default; flush(n) n', async () => {
    for (const [wait, expected] of [[() => nextTurn(), 1], [() => flush(), 3], [() => flush(1), 1], [() => flush(5), 5]]) {
      const c = turnCounter();
      await wait();
      c.stopped = true;
      assert.equal(c.turns, expected);
    }
  });
  test('HA2 waitFor resolves as soon as the condition holds, and fails with its description when it never does', async () => {
    let ready = false;
    setImmediate(() => { ready = true; });
    await waitFor(() => ready, 'the flag');
    assert.equal(ready, true);
    await assert.rejects(waitFor(() => false, 'something that never happens', 20), /timed out after 20 ms waiting for: something that never happens/);
  });
  test('HA3 gate() resolves only when opened, with the given value', async () => {
    const g = gate();
    let value = 'pending';
    g.promise.then((v) => { value = v; });
    await flush();
    assert.equal(value, 'pending');
    g.open('done');
    await flush(1);
    assert.equal(value, 'done');
  });
  test('HA4 sleep() resolves after a real timer', async () => {
    const start = Date.now();
    await sleep(5);
    assert.ok(Date.now() - start >= 4);
  });
});

describe('storage helpers', () => {
  test('HS1 memoryStorage: missing keys read as null; set, get and remove; values visible in map', async () => {
    const s = memoryStorage();
    assert.equal(await s.getItem('k'), null);
    await s.setItem('k', 'v');
    assert.equal(await s.getItem('k'), 'v');
    assert.equal(s.map.get('k'), 'v');
    await s.removeItem('k');
    assert.equal(await s.getItem('k'), null);
  });
  test('HS2 controllableStorage: seeded data, logged calls, read failure is distinct from a missing key', async () => {
    const s = controllableStorage({ dreams: '[]' });
    assert.equal(await s.getItem('dreams'), '[]');
    assert.equal(await s.getItem('missing'), null);
    s.fail('getItem');
    await assert.rejects(s.getItem('dreams'), (e) => e.injected === true && /injected getItem failure/.test(e.message));
    assert.equal(await s.getItem('dreams'), '[]', 'one failure only (times = 1)');
    assert.deepEqual(s.log, [
      { op: 'getItem', key: 'dreams', ok: true },
      { op: 'getItem', key: 'missing', ok: true },
      { op: 'getItem', key: 'dreams', ok: false },
      { op: 'getItem', key: 'dreams', ok: true },
    ]);
    assert.equal(s.pending(), 0);
  });
  test('HS3 a failed write or remove never changes the data; `times` and `key` scope the failure', async () => {
    const s = controllableStorage({ a: '1', b: '1' });
    const error = new Error('disk full');
    s.fail('setItem', { key: 'a', times: 2, error });
    await assert.rejects(s.setItem('a', '2'), (e) => e === error);
    assert.equal(s.data.get('a'), '1', 'the failed write left the stored value unchanged');
    await s.setItem('b', '2');
    await assert.rejects(s.setItem('a', '3'), (e) => e === error);
    assert.equal(s.data.get('a'), '1');
    await s.setItem('a', '4');
    s.fail('removeItem');
    await assert.rejects(s.removeItem('b'));
    assert.equal(s.data.get('b'), '2', 'the failed remove left the key in place');
    assert.deepEqual(Object.fromEntries(s.data), { a: '4', b: '2' });
    assert.deepEqual(s.log.map((x) => `${x.op}:${x.key}:${x.ok}`), ['setItem:a:false', 'setItem:b:true', 'setItem:a:false', 'setItem:a:true', 'removeItem:b:false']);
    assert.equal(s.pending(), 0);
  });
  test('HS4 hold() pauses one call deterministically, so concurrent writes can be interleaved', async () => {
    const s = controllableStorage();
    const h = s.hold('setItem', { key: 'k' });
    const first = s.setItem('k', 'first');
    await h.reached;
    await s.setItem('k', 'second');
    assert.equal(s.data.get('k'), 'second');
    h.release();
    await first;
    assert.equal(s.data.get('k'), 'first', 'the held write completes last');
    assert.deepEqual(s.log.map((x) => x.value), ['second', 'first']);
    assert.equal(s.pending(), 0);
  });
  test('HS5 invalid configuration is refused', () => {
    const s = controllableStorage();
    assert.throws(() => s.fail('clear'), /unknown storage operation "clear"/);
    assert.throws(() => s.hold('multiGet'), /unknown storage operation/);
    assert.throws(() => s.fail('setItem', { times: 0 }), /positive integer/);
  });
});

describe('error helpers', () => {
  test('HE1 syncErrorCode: null when nothing is thrown, the code of the expected class, otherwise the error text', () => {
    class AppError extends Error { constructor(code) { super(code); this.code = code; } }
    assert.equal(syncErrorCode(() => 1, AppError), null);
    assert.equal(syncErrorCode(() => { throw new AppError('audio-invalid'); }, AppError), 'audio-invalid');
    assert.equal(syncErrorCode(() => { throw Object.assign(new Error('boom'), { code: 'x' }); }, AppError), 'Error: boom');
  });
});

describe('helper isolation', () => {
  test('HI1 generic helpers do not depend on application modules', () => {
    for (const file of ['async.js', 'storage.js', 'errors.js']) {
      const src = fs.readFileSync(path.join(path.dirname(module.filename), file), 'utf8');
      assert.doesNotMatch(src, /require\(['"](@\/|\.\.\/|\.\/fakes|\.\/register)/, `${file} must stay generic`);
    }
  });
});
