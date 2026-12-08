// Generic asynchronous test utilities (not a test file). No dependency on application modules.
// Never assert after a fixed sleep: timer granularity differs between machines (~15.6 ms on
// Windows). Wait for a condition (`waitFor`), a hand-opened gate, or explicit event-loop turns.

/** Resolves after `ms` milliseconds (real timer). For simulated work, not for waiting on results. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Resolves after exactly one turn of the event loop (one `setImmediate`). */
const nextTurn = () => new Promise((r) => setImmediate(r));

/** Resolves after `n` turns of the event loop (default 3), letting chained callbacks run. */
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

/**
 * A deferred promise the test resolves by hand (deterministic stand-in for slow native work or
 * I/O): `const g = gate(); …; g.open(value)` resolves `g.promise` with `value`.
 */
function gate() {
  let open;
  const promise = new Promise((r) => { open = r; });
  return { promise, open };
}

module.exports = { sleep, nextTurn, flush, waitFor, gate };
