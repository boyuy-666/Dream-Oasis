# Test helpers

Shared utilities for the Node.js test suites (`node:test`, no test framework). Files here that
end in `.test.js` are tests of the helpers themselves; everything else is support code.

## Running tests

```bash
npm test             # every tests/**/*.test.js (discovered automatically)
npm run test:voice   # tests/voice/*.test.js
npm run test:i18n    # tests/i18n/*.test.js
```

Node.js 22 or later (the quoted glob is expanded by Node's test runner, so the same commands work
in Windows `cmd`/PowerShell and macOS/Linux shells).

## Adding a test

1. Put it in the directory for its subject (`tests/voice/`, `tests/i18n/`, …) and name it
   `<subject>.test.js`; `npm test` finds it without any `package.json` change. Create a new
   directory only when it has tests, and add a `test:<dir>` script only if it is useful.
2. If it loads application code, start with `require('../helpers/register');` (before any `@/…`
   import).
3. Use the helpers below instead of copying them. Keep tests isolated (no shared mutable state
   between files, each test builds its own fakes), deterministic (no fixed sleeps, no real
   network, no wall-clock assumptions) and independent of execution order.

## Files

| File | Purpose | Depends on app code |
|---|---|---|
| `register.js` | Loads the app's TypeScript sources: transpiles `.ts`/`.tsx` on the fly with the project's `typescript` and resolves `@/…` to `src/…` (`.ts`, `.tsx`, `/index.ts`). Exports `ROOT` and `repo(...parts)` (absolute path inside the repository). | — |
| `async.js` | Generic async utilities (below). | no |
| `storage.js` | Generic key-value storage fakes (below). | no |
| `errors.js` | `syncErrorCode(fn, ErrorClass)`: `null` if `fn` does not throw, `error.code` for an instance of `ErrorClass`, otherwise `String(error)`. | no |
| `fakes.js` | Voice-specific fakes: `fakeModelFs`, `fakeRecordingFs`, `fakeDriver`, `fakeEngine`, `whisperLikeEngine`. | yes (`@/voice/models/catalog`) |
| `timezones.js` | Runs a function in a child process with an explicit `TZ` and verified UTC offsets (below). | no (a child may preload `register.js`) |
| `helpers.test.js` | Tests for `async.js`, `storage.js`, `errors.js`, `timezones.js` and `../fixtures/dreams.js`. | no |

Shared test data lives in `tests/fixtures/` (not `*.test.js`, so never run as a suite):
`dreams.js` builds minimal, fictional, deep-frozen dream records with explicit ids, timestamps
and cards (`makeDream`, `makeLegacyDream`, `CARDS`, `localISO`, `deepFreeze`); nothing in it is
random or loads application code.

### `async.js`

- `waitFor(condition, description, timeoutMs = 5000)` — the default way to wait for
  asynchronous progress: checks after every event-loop turn, fails with `description` instead of
  hanging. Never replace it with a fixed `sleep` (timer granularity is ~15.6 ms on Windows).
- `gate()` — a deferred promise: `const g = gate(); … g.open(value)` resolves `g.promise`. Use it
  to hold "slow" native work or I/O until the test decides.
- `flush(n = 3)` — waits `n` event-loop turns (default **three**), letting chained callbacks run.
- `nextTurn()` — waits exactly **one** event-loop turn. `recording-session.test.js` uses it as
  its local `flush`; those tests depend on the single turn, so don't swap it for `flush()`.
- `sleep(ms)` — a real timer; for simulating slow work (e.g. inside a fake), not for waiting on
  results.

### `storage.js`

- `memoryStorage()` — plain in-memory `getItem`/`setItem`/`removeItem`; never fails. `map`
  exposes the values (seed or inspect them directly).
- `controllableStorage(initial = {})` — the same interface with deterministic fault injection,
  for storage-safety tests:
  - `data` (Map) and `log` (completed calls in completion order: `{ op, key, value?, ok }`);
  - `fail(op, { key, times = 1, error })` — the next `times` calls of `op` (for `key` only, if
    given) reject; a failed call never changes `data`. A failed `getItem` is a *read failure*,
    distinct from a missing key (which resolves to `null`);
  - `hold(op, { key })` — the next matching call pauses: `await h.reached`, then `h.release()`;
    use it to interleave concurrent writes without timers;
  - `pending()` — injected failures and holds not yet consumed (assert `0` at the end).
  - It models **failure before mutation**: an injected failure never changes `data`. Real
    AsyncStorage failures are not guaranteed to be atomic or to leave persisted data unchanged,
    so these tests do not prove the app survives partial or corrupted writes; cover such cases
    explicitly (e.g. by seeding `data` with truncated or invalid values).
  - Known limitations (keep tests unambiguous):
    1. `pending()` counts only *unconsumed* failure and hold instructions. A hold that an
       operation has already reached, but that is still waiting for `release()`, is not
       counted, so `pending() === 0` alone never proves that everything has finished. Release
       every hold explicitly (e.g. in `t.after(() => h.release())`) and await every operation
       you started before asserting it.
    2. Failure matching happens *after* a held operation is released. While one call is held,
       another matching call may reach the failure check first and consume the injected
       failure. Avoid combining `hold` and `fail` on the same operation unless the order is
       explicitly controlled, scope failures with `key`, and check `log` to see which call
       failed.

### `timezones.js`

- `runInTimeZone(zone, fn, { input, preload, timeoutMs = 20000, label })` — runs `fn(input)` in
  a child `process.execPath` with `TZ=zone` and returns `{ zone, resolvedZone, offsets, value }`.
  `fn` must be self-contained (it is serialised; load modules inside it) and return JSON. The
  script is passed on stdin: no shell, no machine paths, the same on Windows, macOS and Linux.
  The inherited environment is kept (only `NODE_TEST_CONTEXT` is removed).
- It throws, naming `label` and the zone, when the child throws, exits non-zero, times out or
  returns nothing, and when the child's resolved zone or its UTC offsets at the `PROBES` instants
  (winter, summer, and either side of the 2026 US and EU DST switches) differ from
  `EXPECTED_OFFSETS`. A platform that ignores `TZ` therefore fails instead of passing in UTC.
- `TIME_ZONES` — the date matrix: `UTC`, `Pacific/Kiritimati` (UTC+14), `Pacific/Pago_Pago`
  (UTC−11), `Asia/Shanghai`, `America/New_York` and `Europe/Berlin` (DST). Another zone needs
  its expected offsets added first.
- `zonedDateKey(ms, zone)` — the `YYYY-MM-DD` of an instant in a zone via `Intl`, an expected
  value that does not use the app's date code.
- Use it for code whose result depends on the process time zone; in-process tests with local
  wall-clock inputs (`new Date(y, m - 1, d, h, min)`) stay the default.

## Fakes that look alike but are kept separate on purpose

- `fakeDriver` in `fakes.js` vs the local `fakeDriver` in `recording-session.test.js`: the local
  one adds deferred start/stop (`deferStart`, `deferStop`), start and stop failures (`failStart`,
  `stopFails`) and custom chunk formats (`chunkFormat`); the shared one has `startPending`.
- `fakeModelFs` in `fakes.js` vs the local `fakeFs` in `models.test.js`: the local one supports
  rename failures, wrong download sizes and purges after write; the shared one supports held
  downloads (`holdDownload` / `whenHeld`).
- `thrown` and `code` in `models.test.js` differ from `syncErrorCode` (`thrown` reads `e.code` of
  any error; `code` is asynchronous) and stay local.
- Per-file `world()` factories build the objects each suite needs and stay in their files.

Merge such helpers only when they are genuinely equivalent, and keep the existing tests passing
unchanged when you do.

## Historical regression scripts

`docs/historical-regression/` holds older ad-hoc regression scripts kept for reference. They are
**not** tests and are not discovered by `npm test`; migrating their checks into suites here is a
separate, reviewed task.
