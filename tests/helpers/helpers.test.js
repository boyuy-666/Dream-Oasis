// Phase 3.0.3: tests for the shared test helpers themselves (HA async, HS storage, HE errors,
// HI isolation). They pin the behaviour other suites rely on — in particular the event-loop turn
// counts of nextTurn() and flush(), and the deterministic fault injection of controllableStorage.
// Phase 3.0.4.2 adds HT (time-zone child processes) and HF (dream fixtures).
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { sleep, nextTurn, flush, waitFor, gate } = require('./async');
const { memoryStorage, controllableStorage } = require('./storage');
const { syncErrorCode } = require('./errors');
const { TIME_ZONES, PROBES, EXPECTED_OFFSETS, runInTimeZone, zonedDateKey } = require('./timezones');
const { CARDS, localISO, makeDream, makeLegacyDream } = require('../fixtures/dreams');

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

describe('time-zone helper', () => {
  const HERE = path.dirname(module.filename);
  test('HT1 each matrix zone is really applied: TZ, resolved zone and actual offsets, including both DST switches', () => {
    assert.deepEqual(TIME_ZONES, ['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Shanghai', 'America/New_York', 'Europe/Berlin']);
    for (const zone of TIME_ZONES) {
      const r = runInTimeZone(zone, (input) => ({ tz: process.env.TZ, input }), { input: { n: 1, zone } });
      assert.equal(r.value.tz, zone);
      assert.deepEqual(r.value.input, { n: 1, zone }, `${zone}: input round-trips as JSON`);
      assert.deepEqual(r.offsets.map((o) => o.minutes), EXPECTED_OFFSETS[zone], `${zone}: offsets`);
    }
    const name = (i) => PROBES[i].name;
    const ny = EXPECTED_OFFSETS['America/New_York'];
    const berlin = EXPECTED_OFFSETS['Europe/Berlin'];
    assert.ok(/before US spring/.test(name(2)) && ny[2] === -300 && ny[3] === -240, 'US spring-forward: EST → EDT');
    assert.ok(/before US fall/.test(name(4)) && ny[4] === -240 && ny[5] === -300, 'US fall-back: EDT → EST');
    assert.ok(/before EU spring/.test(name(6)) && berlin[6] === 60 && berlin[7] === 120, 'EU spring-forward: CET → CEST');
    assert.ok(/before EU fall/.test(name(8)) && berlin[8] === 120 && berlin[9] === 60, 'EU fall-back: CEST → CET');
  });
  test('HT2 a failure in the child is propagated with the zone and the label; so is an ignored TZ', () => {
    assert.throws(
      () => runInTimeZone('Asia/Shanghai', () => { require('node:assert/strict').equal(1, 2, 'HR-TEST boom'); }, { label: 'HR-TEST' }),
      (e) => /\[HR-TEST\] \[TZ=Asia\/Shanghai\] child process exited with 1/.test(e.message) && /HR-TEST boom/.test(e.message));
    assert.throws(
      () => runInTimeZone('UTC', async () => { throw new Error('async boom'); }, { label: 'L' }),
      /\[L\] \[TZ=UTC\] child process exited with 1:[\s\S]*async boom/);
    // A child whose zone silently differs from the request is refused, not reported as a pass.
    assert.throws(
      () => runInTimeZone('Asia/Shanghai', () => { process.env.TZ = 'UTC'; return 1; }, { label: 'L' }),
      /\[L\] \[TZ=Asia\/Shanghai\] TZ was not applied: the child resolved UTC/);
  });
  test('HT3 a child that never finishes is stopped by the timeout', () => {
    assert.throws(() => runInTimeZone('UTC', () => { for (;;) { /* spin */ } }, { timeoutMs: 1000, label: 'L' }),
      /\[L\] \[TZ=UTC\] child process failed: timed out after 1000 ms/);
  });
  test('HT4 the child inherits the environment (except NODE_TEST_CONTEXT); bad arguments are refused', () => {
    const { value } = runInTimeZone('UTC', () => Object.keys(process.env));
    const expected = Object.keys(process.env).filter((k) => k !== 'NODE_TEST_CONTEXT' && k !== 'TZ');
    for (const k of expected) assert.ok(value.includes(k), `inherited ${k}`);
    assert.ok(!value.includes('NODE_TEST_CONTEXT'));
    assert.throws(() => runInTimeZone('Mars/Olympus', () => 1), /unsupported zone/);
    assert.throws(() => runInTimeZone('UTC', 'code'), /fn must be a function/);
    assert.throws(() => runInTimeZone('UTC', () => 1, { timeoutMs: 0 }), /timeoutMs must be a positive integer/);
  });
  test('HT5 zonedDateKey is an Intl reference; helper and fixture files stay generic and are never discovered as tests', () => {
    assert.equal(zonedDateKey(Date.UTC(2026, 10, 17, 10, 30), 'Pacific/Kiritimati'), '2026-11-18');
    assert.equal(zonedDateKey(Date.UTC(2026, 10, 17, 10, 30), 'Pacific/Pago_Pago'), '2026-11-16');
    assert.equal(zonedDateKey(Date.UTC(2026, 2, 8, 4, 59), 'America/New_York'), '2026-03-07');
    for (const file of [path.join(HERE, 'timezones.js'), path.join(HERE, '..', 'fixtures', 'dreams.js')]) {
      const src = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(src, /require\(['"](@\/|\.\.\/|\.\/fakes|\.\/register)/, `${path.basename(file)} must stay generic`);
      assert.doesNotMatch(path.basename(file), /\.test\.js$/, `${path.basename(file)} is support code, not a test file`);
      assert.doesNotMatch(src, /Math\.random|node:test/, `${path.basename(file)} uses no randomness and registers no tests`);
    }
    assert.deepEqual(fs.readdirSync(path.join(HERE, '..', 'fixtures')).filter((f) => f.endsWith('.test.js')), []);
  });
});

describe('dream fixtures', () => {
  test('HF1 fixtures are explicit, frozen and fictional; legacy records have only the legacy fields', () => {
    assert.throws(() => makeDream({ createdAt: localISO(2026, 1, 1) }), /explicit id/);
    assert.throws(() => makeDream({ id: 'x' }), /explicit createdAt/);
    const d = makeDream({ id: 'd1', createdAt: '2026-11-17T07:00:00.000Z', dreamDate: '2026-11-16', card: CARDS.epic });
    assert.ok(Object.isFrozen(d) && Object.isFrozen(d.card) && Object.isFrozen(d.moods));
    assert.equal(d.card.rarity, 'epic');
    assert.ok(!('dreamDate' in makeDream({ id: 'd2', createdAt: '2026-11-17T07:00:00.000Z', dreamDate: undefined })));
    assert.deepEqual(Object.keys(CARDS).map((r) => CARDS[r].rarity), ['common', 'rare', 'epic', 'legendary']);
    const legacy = makeLegacyDream({ id: 'l1', createdAt: '2026-11-12T23:50:00.000Z' });
    assert.deepEqual(Object.keys(legacy).sort(), ['card', 'createdAt', 'id', 'mood', 'text']);
    const t = new Date(localISO(2026, 11, 17, 0, 15));
    assert.deepEqual([t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()], [2026, 11, 17, 0, 15], 'localISO is a local wall-clock time');
  });
});
