# Test helpers

Shared utilities for the Node.js test suites (`node:test`, no test framework). Files here that
end in `.test.js` are tests of the helpers themselves; everything else is support code.

## Running tests

Every test command goes through one shared runner, `tools/run-tests.cjs <category>`. The runner
discovers the test files, refuses an empty selection, then runs Node's built-in test runner
(`node --test`) on exactly those files.

| Command | Runner category | Runs | What it covers |
|---|---|---|---|
| `npm test` | `all` | every `*.test.js` under `tests/`, recursively | the full suite: all categories, plus any new directory |
| `npm run test:voice` | `voice` | `tests/voice/*.test.js` | voice: model management, recording, transcription, the voice flow and its UI, dictation, script conversion |
| `npm run test:i18n` | `i18n` | `tests/i18n/*.test.js` | localization: message catalogues, domain labels, locale-aware dates, CJK typography, card layout |
| `npm run test:dreams` | `dreams` | `tests/dreams/*.test.js` | the dream domain: dates and calendar, moods, edit, delete, draft model, creation, card generation and rarity |
| `npm run test:storage` | `storage` | `tests/storage/*.test.js` | storage with injected key-value storage: the ordered draft store and reconciliation |
| `npm run test:helpers` | `helpers` | `tests/helpers/*.test.js` | the shared test helpers and fixtures themselves |
| `npm run test:tools` | `tools` | `tests/tools/*.test.js` | development infrastructure: regression tests for the test runner and strict result validation |

**Discovery**
- A category runs the `*.test.js` files directly in its directory, not in subdirectories.
- `all` walks `tests/` recursively, so a new directory is picked up without any change. It skips
  hidden directories and `node_modules`.
- Files run in sorted order.
- **Symbolic links.** `tests/` itself and a directly selected category directory must be real
  directories: a symbolic link there is refused with an error, and on Windows Node reports a
  directory junction as a link too. Nested symbolic links, to files or directories, are skipped,
  so discovery never leaves the repository's own test directories.
- **Categories cover the current suite.** Today the six registered category commands together
  run exactly the 23 files that `npm test` runs, each file once. A new directory that is not yet
  a registered category is run by `npm test` straight away, but no category command runs it
  until it is registered (see Adding a test).
- Support files that are not `*.test.js` (helpers, `tests/fixtures/`) are never run. Nor are the
  archived scripts in `docs/historical-regression/`, which lie outside `tests/`.

**Empty-test protection.** The runner fails, rather than reporting a pass, when:
- `tests/` or the requested category directory does not exist, is not a directory, or is a
  symbolic link;
- the category, or the whole suite, has no `*.test.js` file;
- for `all`, any registered category directory (voice, i18n, dreams, storage, helpers, tools) is
  missing, is a symbolic link, or has no test file, so a missing category cannot hide behind the
  others' passing tests;
- the category is unknown, or the arguments are wrong.

(Plain `node --test "<glob>"` exits 0 with `tests 0` when the glob matches nothing; that is why
the runner exists.)

**Exit codes**

| Code | Meaning |
|---|---|
| `0` | every selected test passed |
| `1` (or Node's own non-zero code) | a test failed or a test file crashed; also used when the test runner could not be started, ended without a status, or was killed by a signal |
| `2` | usage or discovery error (the cases listed under empty-test protection); nothing was run |

Test output passes through unchanged. The runner adds one line on stderr, for example
`[run-tests] dreams: 7 test files`, and an `[run-tests] error: …` line when it refuses to run.

**Platforms.** Node.js 22.10.0 or later is required (verified: 22.10.0 and 22.23.4; strict mode
and its infrastructure tests need the `test:summary` events that 22.10.0 added, and on older
versions, such as 22.0.0 and 22.6.0, they fail instead of passing). The locked Expo and React
Native packages need 22.13.0 or later anyway; CI uses 22.24.0 (below). The runner uses only
built-in modules and finds
the repository from its own location, so it works from any working directory. It starts Node with
`process.execPath` and explicit arguments: no shell, no glob expansion by the shell, no machine
paths. Paths with spaces work. The npm scripts are plain `node tools/run-tests.cjs <category>`, so
they behave the same in Windows `cmd`, PowerShell, macOS and Linux.

**Limitations**
- The runner guarantees that files were selected, not that every expected test still exists.
  - A selected `*.test.js` file that defines no tests is reported by Node as one passing "test"
    (the file itself).
  - A file whose tests are all skipped passes with a `skipped` count. A skipped suite
    (`describe.skip`) and the tests inside it are not counted at all.
  - Removing individual tests is not detected. Check the reported `tests`, `skipped` and `todo`
    counts; a reviewed inventory or baseline check is separate, later work.
- Test file names must not contain glob characters (`* ? [ ] { } ( ) !`). Node reads its
  arguments as patterns, so the runner refuses such a name with an error.
- All selected files go on one command line. That is fine for today's 23 files; a very large
  suite on Windows could approach the command-line length limit.
- `npm test` and the category commands accept skipped and todo tests and files without tests
  (reported in the counts). `npm run check` refuses them (below).

## Quality check: `npm run check`

One command for everything a change must pass before commit approval. It runs these steps in
order and stops at the first failure (fail-fast). Later steps are then not run, and npm's
`Lifecycle script … failed` line names the failing step:

1. `npm run typecheck`: TypeScript (`tsc --noEmit`).
2. `npm run lint`: application lint (`expo lint`).
3. `npm run lint:tests`: `eslint tests --max-warnings 0`.
4. `npm run lint:tools`: `eslint tools --max-warnings 0`, which also catches syntax errors in the
   tool scripts. `expo lint` does not lint the `.cjs` tools; this step does.
5. `node tools/run-tests.cjs --strict all`: the full suite in strict mode.

It exits 0 only if every step passes. It uses the installed tools only, with no downloads, and
needs no network, signing, model download or device. Every step can still be run on its own.

**Strict mode** (`--strict`, any category). The normal test output is kept: spec on a terminal,
otherwise tap. In addition, a small reporter, `tools/strict-reporter.cjs`, collects Node's
structured events into a results file in a new temporary directory created for that run only,
which the runner validates and deletes afterwards, also when the run fails. A file from an
earlier run can therefore never count for the current one. The collected events are Node's
`test:summary` events (one per test file that ran tests, one overall) and the suite events that
mark a skipped or todo suite: Node counts neither a skipped suite nor the tests inside it in any
summary. Strict mode fails, exit 1 with a `[run-tests] strict check failed: …` line per
problem, when:
- any test failed, was cancelled (a timeout, or cut short by its parent) or was skipped or todo,
  or a suite was skipped or todo;
- no test passed;
- a selected test file produced no summary of its own (it registered no tests, or it crashed),
  more than one, a summary that reports zero tests, or one that reports a failure;
- there is a summary for a file that was not selected;
- a summary is invalid: counts that are not non-negative integers, a `tests` count that is not
  the sum of passed, failed, cancelled, skipped and todo, or a missing success flag;
- there is not exactly one overall summary, it reports a failure, or its counts differ from the
  sum of the per-file counts (a crashed file, or a failure outside a file's own tests, such as an
  error after its tests finished);
- the results file is missing, unreadable or of another format version. This fails safe on a
  Node.js version without `test:summary` events (before 22.10.0).

A non-zero status of the test process always wins: it is returned as is, even when the structured
results look clean (then the line says `the Node test runner exited with status N`). File paths
are compared as absolute paths, case-insensitively on Windows only. No human-readable output is
parsed, and no test count is hard-coded: strict mode does not prove that every earlier test still
exists.

**Exit codes of `npm run check`.** 0: everything passed. Non-zero: the first failing step's code,
for example 2 from `tsc` or a discovery error, or 1 from ESLint, a failing test or a strict
problem.

### Recommended workflow

1. While developing, run the category command for the area you are changing (for example
   `npm run test:dreams`).
2. Before asking for commit approval, run `npm run check`, which includes the full suite in
   strict mode.
3. Report the actual results: test, suite and file counts, and any failure, skip or todo.

### Continuous integration (GitHub Actions)

`.github/workflows/ci.yml` (**Dream Oasis CI**) runs on every branch push, on pull requests into
`main` and manually. It reuses the commands above rather than repeating them:
- **Quality check (Linux)** and **(Windows)**: `npm ci --no-audit`, then `npm run check`, with
  Node.js 22.24.0.
- **Dependency security audit**: `npm audit --audit-level=high --include=dev` on the committed
  lockfile; high or critical vulnerabilities fail, moderate and low ones are listed.

Runs are in the repository's **Actions** tab. A failure there is reproduced locally with the same
command. CI does not replace iOS builds or device testing. Details: `DEVELOPMENT_PLAN.md`,
Phase 3.0.7.

### Infrastructure tests (`tests/tools/`)

`tests/tools/run-tests.test.js` protects the runner and strict mode.
- **Isolation.** Each scenario builds its own scratch repository in the OS temp directory, whose
  path contains spaces. It holds copies of `tools/run-tests.cjs` and `tools/strict-reporter.cjs`
  plus a few fictional test files. It never touches the real `tests/` and never runs the real
  suite or itself.
- **Cleanup.** Scratch directories, including links and junctions, are removed after each test
  even when an assertion fails.
- **Runner processes.** Each is started with `process.execPath`, a 60-second timeout, and
  without the inherited `NODE_TEST_CONTEXT`.
- **No skips.** No infrastructure test is ever skipped, so strict mode stays strict everywhere.
- **Speed.** The suite takes about 3 seconds.

**Platform notes**
- Directory links are created as junctions on Windows, so no elevated rights are needed. RT6 and
  RT7 verify real junctions there: a linked `tests/` or category directory is refused, by its
  category and by `all`, and a nested junction is not followed.
- File symbolic links (RT8) are a separate case, and junction results say nothing about them.
  - **Linux and macOS:** RT8 always creates a real file symbolic link and checks that discovery
    leaves it out and that the linked external test does not run. If the link cannot be created,
    RT8 fails.
  - **Windows:** RT8 tries the real link first. Creating one needs the symbolic-link privilege
    (Developer Mode, or an elevated terminal). Only if Windows refuses with `EPERM` does RT8 use
    its fallback: the real discovery code reads a directory listing that also contains a
    simulated symbolic-link entry named `*.test.js`, which must be left out while an ordinary
    test file next to it is kept. Any other error still fails RT8. The test's diagnostics say
    which way it ran: `native file symbolic link verification: executed and passed`, or
    `native file symbolic link verification: UNAVAILABLE, not tested` followed by
    `fallback discovery verification … executed and passed`. A fallback run is not a native test.
  - RT19 runs the fallback check on every platform; RT20 checks that only a Windows `EPERM`
    selects it; RT21 checks that broken link handling in discovery fails both checks.
  - **Optional native check on Windows:** in a terminal opened as administrator, or with Developer
    Mode enabled (Windows 11: Settings › System › For developers), run
    `node --test --test-name-pattern RT8 tests/tools/run-tests.test.js` and confirm the
    diagnostic line `native file symbolic link verification: executed and passed`. The normal
    `npm run check` does not need it.

## Adding a test

1. Put it in the directory for its subject (`tests/voice/`, `tests/dreams/`, …) and name it
   `<subject>.test.js`. `npm test` and that directory's category command find it without any
   `package.json` change.
   - Create a new directory only when it has tests. `npm test` picks it up immediately.
   - To make it a category of its own:
     1. Add it to `CATEGORIES` in `tools/run-tests.cjs` (`name: 'directory'`).
     2. Add `"test:<name>": "node tools/run-tests.cjs <name>"` to `package.json`.
     3. Update the category list in RT1 of `tests/tools/run-tests.test.js`.

     A registered category must keep at least one test file, or `npm test` fails.
   - Never name a support file `*.test.js`, and don't use glob characters in test file names.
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
