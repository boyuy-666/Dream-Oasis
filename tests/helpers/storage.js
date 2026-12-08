// Generic key-value storage fakes for tests (not a test file). AsyncStorage-shaped: async
// getItem / setItem / removeItem, the interface the app's stores use (`KeyValueStorage`).
// No dependency on application modules.

/** Plain in-memory storage: never fails, no delays. `map` exposes the stored values. */
function memoryStorage() {
  const map = new Map();
  return { map, async getItem(k) { return map.has(k) ? map.get(k) : null; }, async setItem(k, v) { map.set(k, v); }, async removeItem(k) { map.delete(k); } };
}

const OPS = ['getItem', 'setItem', 'removeItem'];

function checkOp(op) {
  if (!OPS.includes(op)) throw new Error(`unknown storage operation "${op}" (expected one of ${OPS.join(', ')})`);
}

/**
 * In-memory storage with deterministic fault injection, for storage-safety tests. Timer-free:
 * nothing depends on real time.
 *
 * - `data`: Map of stored values (seed it directly, e.g. with invalid JSON for corruption cases).
 * - `log`: completed calls in completion order: `{ op, key, value?, ok }` (`ok: false` = injected
 *   failure). A failed call never changes `data`.
 * - `fail(op, { key, times = 1, error })`: the next `times` calls of `op` (for `key` only, if given)
 *   reject with `error` (default: an Error with `injected: true`). A failed `getItem` is a *read
 *   failure*, distinct from a missing key (which resolves to null).
 * - `hold(op, { key })`: the next call of `op` (for `key`, if given) pauses before it runs;
 *   `await h.reached` resolves once a call is paused there, `h.release()` lets it continue. Use it
 *   to interleave concurrent writes deterministically.
 * - `pending()`: number of injected failures and holds not yet consumed (assert 0 at the end).
 *
 * Model, not proof: an injected failure always happens *before* any change (failure-before-
 * mutation). Real AsyncStorage failures are not guaranteed to be atomic or to leave persisted data
 * unchanged, so passing tests here do not show that the app survives partial writes.
 */
function controllableStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const log = [];
  const failures = [];
  const holds = [];
  const matches = (entry, op, key) => entry.op === op && (entry.key === undefined || entry.key === key);

  async function run(op, key, value) {
    const h = holds.findIndex((x) => matches(x, op, key));
    if (h >= 0) {
      const hold = holds.splice(h, 1)[0];
      hold.markReached();
      await hold.released;
    }
    const f = failures.findIndex((x) => matches(x, op, key));
    if (f >= 0) {
      const failure = failures[f];
      failure.times -= 1;
      if (failure.times <= 0) failures.splice(f, 1);
      log.push(op === 'setItem' ? { op, key, value, ok: false } : { op, key, ok: false });
      throw failure.error;
    }
    let result;
    if (op === 'getItem') result = data.has(key) ? data.get(key) : null;
    else if (op === 'setItem') data.set(key, value);
    else data.delete(key);
    log.push(op === 'setItem' ? { op, key, value, ok: true } : { op, key, ok: true });
    return op === 'getItem' ? result : undefined;
  }

  return {
    data,
    log,
    getItem: (key) => run('getItem', key),
    setItem: (key, value) => run('setItem', key, value),
    removeItem: (key) => run('removeItem', key),
    fail(op, { key, times = 1, error } = {}) {
      checkOp(op);
      if (!Number.isInteger(times) || times < 1) throw new Error('times must be a positive integer');
      failures.push({ op, key, times, error: error ?? Object.assign(new Error(`injected ${op} failure`), { injected: true }) });
    },
    hold(op, { key } = {}) {
      checkOp(op);
      let markReached;
      let release;
      const reached = new Promise((r) => { markReached = r; });
      const released = new Promise((r) => { release = r; });
      holds.push({ op, key, markReached, released });
      return { reached, release };
    },
    pending: () => failures.length + holds.length,
  };
}

module.exports = { memoryStorage, controllableStorage };
