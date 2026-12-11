# Historical regression checks — audit and migration plan (Phase 3.0.4.1)

Audit date: 8 December 2026 · Branch `fix/production-cleanup` · HEAD `b6f3efc` · `main` `4b7bf27`

Status: reviewed and conditionally approved by the owner on 8 December 2026. The owner's
product and planning decisions are recorded in
[section 11](#11-owner-decisions-and-remaining-questions) and applied throughout.

This document plans how the 189 checks of the seven archived Node regression scripts
(`docs/historical-regression/node/*.regression.js`) move into the active `node:test` suite. It
also reviews the 16 archived Playwright scripts at scenario level. This is planning only. No
production code, active test, archived script, dependency or package script was changed.

The per-check mapping is `check-mapping.tsv` (next to this file). It has one row per historical
check, 189 rows, with these 15 columns (`active_test` added in 3.0.4.8):

| Column | Meaning |
|---|---|
| `check_id` | Stable ID `HR-<SCRIPT>-<nn>`, numbered in source order. `HR-DRAFT-06…16` are the eleven `D6` field cases. `HR-RAR-03…10` are the eight boundary values. `HR-RAR-12…15` are the four distribution checks. |
| `script`, `original_check`, `line` | Archived script, its check label or message, and the source line. |
| `behavior`, `module` | The behaviour the check tests and the production module that owns it today. |
| `validity` | Whether the check is still a correct statement of approved behaviour (see [section 4](#4-validity-findings)). |
| `existing_test` | The active test that covers the check, fully or partly, or `—`. |
| `classification` | `MIGRATE`, `ALREADY_COVERED`, `REFACTOR`, `DEFER`, `OBSOLETE` or `MANUAL_E2E`. |
| `proposed_file`, `helper_fixture` | Target active test file, and the helper or fixture it needs. |
| `reason`, `target` | Justification, and the subphase that does the work. |
| `flags` | Cross-cutting markers: `TZ`, `CLOCK`, `RANDOM`, `TIMING`, `GLOBAL_STATE`, `TAUTOLOGY`, `STALE`, `DATE_PLAN`, `LEGACY`, `PHASE_3_1`, `PHASE_3_2` and `DUPLICATE`, or `—` when none apply. `DATE_PLAN` marks checks that touch the effective-date rule (owner decision 2), which the Phase 3.4 statistics work builds on. |
| `active_test` | Added in 3.0.4.8: the verified active test(s) for the check, as `<file> <test ids>`. ALREADY_COVERED rows name the existing covering tests; the two DEFER rows state their deferred status and future phase, with no invented test. `existing_test` keeps the implementation history. |

Classification meanings:

- **MIGRATE**: the check is valid, untested and deterministic. Port it as a behavioural test.
- **REFACTOR**: the behaviour is valid, but the check is nondeterministic, tautological, stale
  or needs the time-zone matrix. Rewrite it before porting.
- **ALREADY_COVERED**: an active test already asserts the same behaviour (cited by test ID).
- **DEFER**: the check depends on behaviour scheduled to change, or on code that is not
  testable yet. The reason names the phase.
- **OBSOLETE**: the check tests behaviour that no longer exists.
- **MANUAL_E2E**: the check needs the running app.

## 1. Baseline verification

| Item | Expected | Found |
|---|---|---|
| Branch | `fix/production-cleanup` | ✓ |
| HEAD | `b6f3efc5bb8678fe419d92a7e561a2c6dbd1a34f` | ✓ (equal to `origin/fix/production-cleanup`) |
| `main` | `4b7bf279d49d8ca8c0a54ed5f3932cdf03b271c3` | ✓ |
| `npm test` | 334 tests, 68 suites, all pass | ✓ |
| `test:voice` / `test:i18n` / helpers | 269 / 54 / 11 | ✓ |
| `SHA256SUMS` | 31 entries | 31/31 OK, archived files unchanged |

## 2. Classification totals

| Script | Checks | MIGRATE | REFACTOR | ALREADY_COVERED | DEFER | OBSOLETE | MANUAL_E2E |
|---|---:|---:|---:|---:|---:|---:|---:|
| `dates.regression.js` | 29 | 20 | 8 | 1 | 0 | 0 | 0 |
| `date-edit.regression.js` | 10 | 8 | 2 | 0 | 0 | 0 | 0 |
| `edit.regression.js` | 23 | 20 | 1 | 1 | 1 | 0 | 0 |
| `delete.regression.js` | 10 | 9 | 0 | 0 | 1 | 0 | 0 |
| `rarity.regression.js` | 19 | 13 | 5 | 1 | 0 | 0 | 0 |
| `moods.regression.js` | 47 | 47 | 0 | 0 | 0 | 0 | 0 |
| `draft.regression.js` | 51 | 44 | 5 | 2 | 0 | 0 | 0 |
| **Total** | **189** | **161** | **21** | **5** | **2** | **0** | **0** |

Reconciliation: 161 + 21 + 5 + 2 + 0 + 0 = **189**.

By target subphase:

| Subphase | 3.0.4.2 | 3.0.4.3 | 3.0.4.4 | 3.0.4.5 | 3.0.4.6 | 3.0.4.7 | Phase 3.1 | Phase 3.1/3.2 | none (covered) | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Checks | 28 | 35 | 39 | 9 | 50 | 21 | 1 | 1 | 5 | **189** |

**Mapping verification** (repeated before the commit):

- 189 data rows plus one header row, with 189 unique `check_id` values.
- 14 tab-separated fields per row, none empty, with no leading or trailing whitespace.
- Exactly one classification per row, taken from the six allowed values.
- Classification totals and subphase totals both reconcile to 189.
- Every row names its archived script and source line. Per script, the row count equals that
  script's check count (29 / 10 / 23 / 10 / 19 / 47 / 51).

The owner's review on 8 December 2026 changed no classification. Only row notes were updated:
HR-DATES-14/15/16, HR-DEDIT-08/10, HR-EDIT-07, HR-DEL-10 and HR-DRAFT-01.

**Why OBSOLETE = 0 and MANUAL_E2E = 0.** All 189 checks exercise pure functions that still
exist in `src/utils`, `src/data` and `src/utils/draftStore.ts`.

- **No OBSOLETE checks.** Stale checks test today's modules through an outdated expectation, so
  they are REFACTOR, not OBSOLETE (`HR-DEDIT-10`; Phase 3.0.4.7 handles the random ones). The
  obsolete prototype behaviour is confined to `speech.regression.js` and `voice.regression.js`.
  Those two scripts are outside the 189 and are not migrated: `src/speech` and the Base Q5_1
  model no longer exist, and `tests/voice/models.test.js` supersedes the voice checks.
- **No MANUAL_E2E checks.** UI-level behaviour lives in the Playwright scripts, which are
  inventoried separately in [section 7](#7-playwright-and-manual-inventory).

## 3. Existing coverage, verified against the active tests

The 5 ALREADY_COVERED checks, each confirmed by reading the cited assertion:

| ID | Historical check | Active test that asserts it |
|---|---|---|
| HR-DATES-18 | long / weekday formats | `tests/i18n/i18n.test.js` **DT2**: `formatKeyWeekday('2026-11-17') === 'Tuesday, November 17'`. **DT1/DT4**: `formatKeyLong('2026-12-01')` in English. |
| HR-EDIT-22 | new-dream generation still works | `tests/i18n/i18n.test.js` **LZ1**: `generateCard` returns one of the four rarities. **DV2** exercises `generateCard` for every symbol word. |
| HR-RAR-19 | stored card keeps its rarity | `tests/i18n/i18n.test.js` **PR1**: "rarity key is passed through, never re-rolled", on a frozen record. **PR4/LZ3** repeat it across locales. The historical form was tautological, since it parsed a local string that `generateCard` never touches. |
| HR-DRAFT-02 | blank form is not meaningful | `tests/voice/dictation.test.js` **D10**: `isMeaningful(blankFields('quick')) === false`. |
| HR-DRAFT-06 | text makes the form meaningful | `tests/voice/dictation.test.js` **D10**: dictated text makes a blank form meaningful. |

Checks that were **considered and rejected** as ALREADY_COVERED, because the coverage is only
partial. They are MIGRATE, and only the missing assertions are added:

- **HR-DATES-17** (chip formats): DT2 asserts the English "Today" chip and the Chinese variants,
  but not the English "Yesterday · Nov 16" or "Oct 20, 2026" chips.
- **HR-DATES-27** (compare and format months): DT2 covers `formatMonth`, but not `compareMonths`.
- **HR-RAR-18** (title and element for "flying"): PR1 asserts this only indirectly, through the
  Chinese labels 飞翔之遐想 and 风.
- **HR-DRAFT-24** (preview excerpt): PR5 does not assert `isTitle` or the English mode label.
- **HR-DRAFT-18** (full draft round-trip): D11 and LC16 round-trip only dictated text.
- **HR-MOODS-01/05** (catalogue): DV1 checks the count of 18 moods, not order, labels or
  uniqueness.
- **HR-MOODS-30/45/46** (mood labels and views): DV4 tests `i18n/domain.moodLabelFor`, a
  different function from `moodSelection.moodLabel` and the view model.

### Coverage gaps (no active test, no historical check)

These were found while auditing. They are not among the 189 and are listed so later subphases
can decide:

1. **`dreamStats` (`src/utils/stats.ts`)** has no test at all. It drives Night Streak, the
   seven-day activity indicators, the "This Week" count and the rarity totals. It currently
   counts **`createdAt`** days, and `thisWeek` uses a rolling 7 × 24 h window on `createdAt`.
   Both contradict the approved rules (owner decision 1). The change and its tests belong to
   **Phase 3.4**. Do **not** write characterisation tests that freeze the `createdAt` behaviour.
2. **`effectiveDreamDate` when both `dreamDate` and `createdAt` are invalid** currently returns
   the real clock's date (`todayKey()`). The owner has ruled that today's date must not be
   fabricated; the proposed Unknown Date behaviour is in [section 5](#5-known-defects-scheduled-changes-and-deferred-behaviour)
   and its design belongs to Phase 3.1. No migrated test asserts the current fallback, and the
   fixtures keep `createdAt` valid wherever a date is derived.
3. **`DreamsContext` list operations** (`updateDream`, `removeDream`, ordering, the
   load/first-launch/read-failure paths) have no unit tests. They are React state plus
   AsyncStorage. `HR-EDIT-07` and `HR-DEL-10` wait for these in Phase 3.1.
4. **`isFutureKey`** is referenced only by DC6's source-text regex on the date picker. 3.0.4.2
   adds behavioural tests (`HR-DATES-12`); DC6 stays as it is.
5. **`createDreamRecord` id selection and the `dreamDate` default** are tested nowhere today
   (`HR-DRAFT-33…37`, `HR-DEDIT-10`).

### Duplicates (one combined test, every check keeps its own TSV row)

| Combined test (proposed) | Checks |
|---|---|
| Edit keeps id, createdAt and card | HR-EDIT-01, HR-EDIT-02, HR-DEDIT-03, HR-MOODS-34 |
| Edit keeps motif, card number, rarity and element in the view | HR-DEDIT-04, HR-EDIT-09, HR-EDIT-10 |
| Edit writes `moods` and the primary `mood` | HR-EDIT-04, HR-MOODS-33 |
| Approved odds table 50/32/14/4 | HR-RAR-02, HR-EDIT-21, HR-MOODS-44 |
| Deterministic card content for the same input | HR-RAR-17, HR-RAR-18, HR-MOODS-43 |
| Mood catalogue (More list, new keys, removed moods) | HR-MOODS-02, HR-MOODS-03, HR-MOODS-04 |
| Delete removes exactly one (list and rarity count) | HR-DEL-01, HR-DEL-05 |
| New-dream date rule (missing → today, future or invalid rejected) | HR-DEDIT-10, HR-DRAFT-32 |

A combined test must keep the individual check IDs in its assertion messages (for example
`'HR-EDIT-01 id preserved'`), so a failure still names the historical check.

## 4. Validity findings

| Finding | Checks | Disposition |
|---|---|---|
| **Stale mirror.** The check re-implements an older DreamsContext rule in which a future or invalid date fell back to today. Current `createDreamRecord` rejects both with `DreamValidationError` and defaults only a missing date. | HR-DEDIT-10 | REFACTOR against the real `createDreamRecord`. Do not migrate the mirror. |
| **Tautology.** The reported check is `ok(true)`. Grid errors appear only as extra lines from the loop. | HR-DATES-24 | REFACTOR into a real assertion per month (72 cases). |
| **Tautology.** The check parses a local JSON string and compares it to itself. | HR-RAR-19 | ALREADY_COVERED by PR1/PR4/LZ3, which assert the real guarantee. |
| **Real clock.** `applyDreamEdit` has no `now` parameter, and the check uses `todayKey()`. | HR-DEDIT-08 | REFACTOR (see [section 6](#6-deterministic-design)). No production change. |
| **Real randomness.** A 1 M-roll simulation, and 200 cards expected to give more than one rarity. | HR-RAR-12…16 | REFACTOR into exact, deterministic tests. |
| **Global state.** The check hand-patches the global `Math.random`. | HR-EDIT-20 | REFACTOR with `t.mock.method(Math, 'random')`. |
| **Timing.** Fixed `sleep` delays order the draft writes. | HR-DRAFT-38, 39, 40, 47, 48 | REFACTOR with `controllableStorage.hold` and `gate`. |
| **Time zone.** The assertion is trivially true in UTC. | HR-DATES-07…10, 13, 14, 29 | REFACTOR into the time-zone matrix. |
| **Script-local logic.** The check tests the script's own copied list or loader code, not production. | HR-EDIT-07, HR-DEL-10 (and the mirror in HR-DEDIT-10) | The copied implementations are **not** migrated and are never presented as production integration tests. HR-EDIT-07 and HR-DEL-10 are DEFERRED (Phase 3.1, Phase 3.1/3.2) with explicit acceptance criteria (section 9). HR-DEDIT-10 is rewritten against the real `createDreamRecord`. |
| **Weak.** A `typeof` check only. | HR-EDIT-22 | ALREADY_COVERED by stronger tests (LZ1, DV2). |
| **Prose sentinel.** The script asserts the English text "Choose at least one feeling before saving your dream." | HR-MOODS-20 | Assert `EMPTY_MOODS_ERROR` by identity. The UI maps it to localized text (CLAUDE.md). |

Every other check was re-read against the current source and states current approved
behaviour.

## 5. Known defects, scheduled changes and deferred behaviour

**Rule:** migrated tests protect approved behaviour. They must not freeze known defects or
behaviour that is scheduled to change.

### Phase 3.1: storage safety

`DreamsContext` loads with `let list = SAMPLE_DREAMS` and catches both read failures and
`JSON.parse` failures, showing the samples in memory without writing. The comment says "never
overwrite what is stored". However, every later add, edit or delete goes through `mutate`, which
computes the next list from `dreamsRef.current` (the in-memory samples) and writes it to
`dream-oasis:dreams:v1`. One read failure followed by one save therefore **replaces the user's
stored dreams with the samples plus the new dream.**

This is a known defect. No migrated test asserts the current fallback.

The approved Phase 3.1 safety requirements (owner decision 4):

- Distinguish missing data from storage read failures.
- Never substitute sample dreams when a read or parse fails, and never silently initialise an
  empty replacement dataset.
- Block entry into the main application while persisted dream data cannot be safely loaded.
- Block dream mutations and destructive storage writes in that state.
- Show a localized error state with a Retry action.
- Preserve the existing persisted data.

Implementation and the related production safety tests belong to Phase 3.1, not to Phase 3.0.4.

- **HR-DEL-10** (loader semantics) and **HR-EDIT-07** (list replacement) are DEFERRED to Phase
  3.1. Their future acceptance criteria are in section 9.
- **HR-DEL-09** migrates only the pure `removeDream(...) → []` part. Persisting `"[]"` is
  re-tested in Phase 3.1 (HR-DEL-10a).
- The draft-store checks (HR-DRAFT-41…51) test `draftStore.ts`, which already separates "missing"
  from "unreadable" (`backupInvalid`). They are safe to migrate now.

### Phase 3.2: sample dreams for new installs

The approved Phase 3.2 behaviour (owner decision 5):

- New installations start with an empty dream collection.
- Existing persisted sample dreams remain unchanged. They are user data and are never
  automatically deleted, regenerated or relabelled.
- Their IDs, cards, dates and rarity are never modified.

HR-DEL-10 keeps its original ID but is tracked as two requirements:

| Requirement | Status | Future test |
|---|---|---|
| **HR-DEL-10a**: a persisted empty collection `"[]"` loads as empty, and is never reseeded, replaced or overwritten | Approved, kept | Phase 3.1, against the real loader |
| **HR-DEL-10b**: a missing key loads the samples | Intentionally changing | Phase 3.2 replaces it with "a missing key loads an empty collection", plus "persisted samples load unchanged" |

A read or parse failure is neither case: it is the Phase 3.1 blocked state.

Active test **LZ1** (`tests/i18n/i18n.test.js`) is not historical. It protects the Record
screen's **sample-text insertion** behaviour: the localized sample text and title fill the form,
and a typed title is kept. That feature is distinct from the **automatic seeding of sample
dreams** on first installation, which Phase 3.2 removes. The two features must not be conflated:
removing first-install seeding does not by itself remove or change sample-text insertion. When
Phase 3.2 is implemented, revise only the assertions (in LZ1 or elsewhere) that are actually
affected by the approved Phase 3.2 changes.

### Effective dream date, Night Streak and Last 7 Days

**Effective dream date (owner decision 2).** The intended resolution is:

1. a valid stored `dreamDate`;
2. otherwise, the local calendar date of a valid `createdAt`.

The checks flagged `DATE_PLAN` are HR-DATES-13…16, 28, 29, HR-DEDIT-01 and 10, and HR-DRAFT-32.
They state this rule and are migrated. Every migrated case uses a valid `createdAt`.

**When both values are invalid**, the current code returns the real clock's date. This must not
become a regression requirement. The proposed **Unknown Date** behaviour, to be designed in
Phase 3.1:

- Preserve the original record, its ID, card and dream content.
- Do not fabricate today's date.
- Exclude unknown dates from date-based statistics.
- Allow future recovery or correction. The exact recovery interface needs further design in
  Phase 3.1.

`effectiveDreamDate` and its callers are not modified in Phase 3.0.4.

**Dream statistics (owner decision 1).** These rules are reconfirmed and are implemented in the
appropriate **Phase 3.4** task, not during historical test migration:

- Night Streak uses the effective dream occurrence date, not the save timestamp.
- Multiple dreams on the same calendar date count as one streak day.
- A streak may end yesterday if no dream has been recorded today.
- Last 7 Days means today and the previous six local calendar dates. A rolling 168-hour window is
  not used.
- The dream count represents individual dream records, not distinct recorded days.
- The seven-day activity indicators represent distinct recorded calendar dates.
- The misleading "This Week" wording is replaced by "Last 7 Days", with consistent Chinese
  localization.

No historical check covers `dreamStats`, so the migration does not conflict with this change.
The statistics tests are written together with the Phase 3.4 change, not before.

**Default record date (owner decision 3).** Yesterday remains the default for a new Record form
(HR-DRAFT-01). Users can still select today or any earlier valid date, and future dream dates are
never allowed (HR-DATES-12, HR-DRAFT-32, HR-DEDIT-08). No production behaviour changes in Phase
3.0.4.

### SQLite (out of scope)

No migrated test may depend on AsyncStorage-specific behaviour beyond the `getItem`, `setItem`
and `removeItem` contract that `memoryStorage` and `controllableStorage` model.

- The draft-store tests use `createDraftStore(storage, …)` with an injected store, so they carry
  over to any adapter.
- The keys `dream-oasis:dreams:v1` and `dream-oasis:new-dream-draft:v1` are asserted only where
  the production constant is imported (`DRAFT_KEY`), never retyped.

## 6. Deterministic design

| Source of nondeterminism | Where | Replacement |
|---|---|---|
| **Randomness: rarity roll** | HR-RAR-03…16, HR-EDIT-20, HR-DRAFT-33 | **Boundaries:** call `rollRarity(() => v)` with the eight historical values plus 1.0 (the guard). **Exact distribution:** feed `rollRarity` the 10,000 values `k / 10000`. This gives exactly **5,000 / 3,200 / 1,400 / 400** (verified during this audit), a deterministic proof of 50/32/14/4. **Per-card roll:** `t.mock.method(Math, 'random', …)` with a fixed sequence that maps to each rarity, then assert `generateCard` returns each one. **No re-roll on edit:** the same mock, asserting `callCount() === 0`. `t.mock` restores itself after the test. No million-roll simulation. |
| **Fixed sleeps** | HR-DRAFT-38, 39, 40, 47, 48 (`sleep(2)`, 5 ms and 8 ms delays). The Playwright scripts have 12 `waitForTimeout` calls. | `controllableStorage.hold('setItem')`, `await h.reached`, assert the intermediate state, then `h.release()` and `flush()`. Use `gate()` to sequence callers, and `waitFor(cond, desc)` for conditions. Never use `sleep` to create an interleaving. |
| **Real system time** | HR-DEDIT-08. Also `effectiveDreamDate`'s `todayKey()` fallback (gap 2), which is not tested at all. | Owner decision 6: **no experimental Node clock mocking in Phase 3.0.4**, and no production signature changes to add a clock. Use explicit `now` parameters wherever they exist: `todayKey`, `yesterdayKey`, `isFutureKey`, `formatDreamDateChip`, `createDreamRecord`, `newDreamError`, `blankFields` and `isMeaningful`. Otherwise use fixed dates, deterministic fixtures, explicit time-zone child processes, and stable past and future inputs. For `applyDreamEdit`, which has no `now`: reject `'9999-12-31'`, accept a fixed past date, and accept a key built from `new Date()` in the same test. The exact today/tomorrow boundary is tested through `isFutureKey(key, now)` (HR-DATES-12). |
| **Machine paths** | `delete.regression.js` and `rarity.regression.js` take absolute paths from argv. The Playwright scripts use `localhost:8770`, and `dbg.js` had a local output path (sanitized). | Import with `@/` via `tests/helpers/register.js`. Read files with `repo()`. Never hardcode paths. |
| **Time-zone dependence** | HR-DATES-07…10, 13, 14, 29. The historical scripts relied on the shell's `TZ`. | In-process tests build dates with the local constructor `new Date(y, m, d, h, min)` and assert keys only, so they pass in any zone. A **time-zone matrix** re-runs the TZ-sensitive group in child processes, as DT4 does: `UTC`, `Pacific/Kiritimati` (UTC+14), `Pacific/Pago_Pago` (UTC−11), `America/New_York` and `Europe/Berlin` (DST), and `Asia/Shanghai`. The DST checks run under the two DST zones; the UTC−11 and UTC+14 coverage is kept. |
| **Shared state** | `draft.regression.js` keeps one module-level fake storage with counters (`failSet`, `failGet`, `failRemove`) across checks. The moods and edit scripts reuse mutable objects. | One `memoryStorage()` or `controllableStorage()` per test, with `assert.equal(s.pending(), 0)` at the end. Fixture records are deep-frozen, so any mutation throws (the PR1 pattern). |
| **Source-string matching** | None among the 189. The active DC6 matches picker source text. | Behavioural tests only. DC6 is left as it is. |
| **Stale selectors** | Playwright: English label text (`'Peaceful (primary)'`, `'Keep at least one feeling.'`, `'No changes yet.'`). The UI is now localized and these strings come from catalogues. | If E2E is reintroduced, select by `testID` or accessibility role and build expected text from `MESSAGES.en` (see section 7). |

### Known limitations of `controllableStorage` (`tests/helpers/storage.js`)

These follow from the current implementation. They must be considered when writing the
draft-store tests, and should be added to `tests/helpers/README.md` in 3.0.4.6. This subphase
does not edit that file.

1. **`pending()` does not count holds that have already been consumed but are still awaiting
   release.** A hold is removed from the list as soon as an operation reaches it. So `pending()`
   can be `0` while that operation is still suspended. Always `release()` every hold, and await
   the operation (or `flush()`) before asserting `pending() === 0`.
2. **Failure matching occurs after a held operation is released.** A held operation looks up
   injected failures only after `release()`. A `fail()` registered while the operation is held
   therefore applies to it. A failure registered before the hold is consumed by the first
   operation that reaches the failure check, which may be a later, unheld call. Register failures
   for the exact operation you mean, prefer `key`-scoped entries, and check `log` to confirm which
   call failed.

It also models **failure before mutation**: an injected failure never changes `data`, whereas
real AsyncStorage failures are not guaranteed to be atomic. This is already documented.

### Remaining limitations (accepted)

- **`applyDreamEdit` has no injectable clock.** Its future-date check runs against the real date,
  so the exact today/tomorrow edge cannot be tested through it without clock mocking. The edge is
  covered at the `isFutureKey(key, now)` level. The `applyDreamEdit` tests use inputs whose result
  cannot change with the clock. The one exception, "a key built from `new Date()` is accepted",
  could only flip if the test ran across local midnight between building the key and the call,
  and even then the earlier key would still be accepted.
- **`effectiveDreamDate` with both values invalid** depends on the clock and is intentionally
  untested until Phase 3.1 defines Unknown Date.
- **Time-zone matrix.** The matrix depends on the ICU time-zone data shipped with Node. The
  existing DT4 test already relies on it.

## 7. Playwright and manual inventory

These 16 scripts are **not** part of the 189. They target a web export served on
`localhost:8770` with the November 2026 UI. They use label-text selectors and
`waitForTimeout` sleeps. Playwright is not installed and was not run. The scripts are reviewed
at scenario level, and the valuable workflows are kept as a future E2E backlog and as the
on-device manual checklist.

| Script | `ok()` | Scenarios | Still valuable | Stale or obsolete | Disposition |
|---|---:|---|---|---|---|
| `cal-e2e.js` | 48 | Record date picker defaults (yesterday) and no future dates; crossing midnight; Edit date with the Unsaved Changes guard; Calendar grid, counts, empty day, navigation across years and leap day; delete from the calendar; persistence after restart; empty collection without samples | Date picker and calendar navigation; midnight crossing; edit-date guard; restart persistence | "Empty collection without samples" depends on Phase 3.2 | **Future E2E + manual.** Pure parts are already in HR-DATES. Re-check the sample expectations after 3.2. |
| `delete-e2e.js` | 24 | Dialog keep / tap outside / Escape; single deletion; filters after deletion; storage failure then retry; persisted `[]`; samples not returning after restart; empty Home | Dialog dismissal paths; failure and retry; `[]` persistence | "Samples don't return" (Phase 3.2); storage-failure handling (Phase 3.1) | **Manual now**, re-specify after 3.1/3.2 |
| `dialog-e2e.js` | 17 | Edit Unsaved Changes dialog (keep editing / discard / save); save-failure validation | Yes | English selectors | **Manual + future E2E** |
| `draft-e2e.js` | 53 | A1–A7 autosave/debounce; B1–B17 recovery dialog; C1–C8 permanent-write failure and retry; D1–D6 discard; E1–E4 autosave failures; F1–F2 background flush; G1–G4 reconciliation of a committed draft; H1 corrupt draft set aside; I1 zero moods; J1–J3 rendering | Recovery and reconciliation flows are the highest-value E2E in the archive | Timing via `waitForTimeout` | **Future E2E (priority) + manual.** Store-level logic is in HR-DRAFT-38…51. |
| `drafts-e2e.js` | 19 | Edit People/Tags pending inputs, case-insensitive duplicates, commas | Yes (`commitPending` at UI level) | English selectors | **Manual + future E2E.** Pure part: HR-DRAFT-26. |
| `edit-e2e.js` | 30 | Edit Dream flow, persistence, motif frozen, failure handling, invalid id | Yes | English selectors | **Manual + future E2E.** Pure parts: HR-EDIT. |
| `moods-e2e.js` | 40 | R1–R20 Record mood flow; E1–E14 edit flow | Ordering, 3-mood limit, More expansion | **Obsolete expectations:** R2/R20 (Peaceful default), R3 (Eerie among the five visible), R5 ("last feeling cannot be removed"). These are superseded by `DEFAULT_MOODS = []`, the move of Eerie to More, and refine-e2e. | **Do not revive.** Use refine-e2e as the reference. |
| `refine-e2e.js` | 42 | Zero-mood default and save validation; 18 chips; ordering; edit flows; persistence | Yes (the current mood UX) | English selectors | **Manual + future E2E** |
| `moods-shot.js`, `picker-shot.js`, `shoot.js` | — | Screenshots (`shoot.js` targets the HTML prototype on `localhost:8765`) | No (visual reference only) | Prototype and November UI | **Not migrated** (archive only) |
| `native.js`, `native2.js` | — | Scripted screenshots from argv | No | — | **Not migrated** |
| `dbg.js`, `dbg-edit.js`, `dbg-b14.js` | — | Debug snippets | No | — | **Not migrated** |

Fixtures and tools: `node/seed.js` (seven fictional dreams) is the model for the new minimal
`tests/fixtures/dreams.js`. `playwright/cal-seed.js` (America/Los_Angeles, a legacy record
without `dreamDate`) informs the time-zone and legacy fixtures. `serve.js`,
`tools/coarse-timers.js` (simulates Windows timer granularity) and `tools/re.js` (scratch) are
not migrated. `coarse-timers.js` remains a useful idea for a later flakiness audit.

**Manual device checklist additions** (iPhone development build), taken from the valuable
scenarios above:

- draft recovery after force-quit;
- recovery when the draft was already committed;
- a corrupt draft set aside;
- the edit-date Unsaved Changes guard;
- delete-dialog dismissal paths;
- a deleted dream not returning after restart;
- calendar navigation across years and leap day;
- the 3-mood limit and More expansion in both languages.

These belong in the Phase 3.0.4.8 regression checklist. They are not new automated tests.
The owner approved keeping these Playwright scenarios as a future manual and E2E backlog. Any
future E2E tooling is a separate decision; no Playwright dependency is added in Phase 3.0.4.

## 8. Proposed directory structure and files

```
tests/
  dreams/                       # pure dream-domain logic (new)
    dream-dates.test.js         # 3.0.4.2  dreamDates: validation, arithmetic, today/yesterday/future,
                                #          effective date, formats, grids, months, grouping, TZ matrix
    mood-selection.test.js      # 3.0.4.3  moods catalogue, toggleMood, validation, effectiveMoods, labels, views
    dream-edit.test.js          # 3.0.4.4  applyDreamEdit, date edit, motif freeze, legacy shapes, no re-roll
    dream-delete.test.js        # 3.0.4.5  removeDream
    dream-draft.test.js         # 3.0.4.6  blankFields/isMeaningful/serialize/parse/preview/commitPending/buildDreamInput
    dream-create.test.js        # 3.0.4.6  newDreamError, createDreamRecord, findByDraftId
    card-generation.test.js     # 3.0.4.7  RARITY_ODDS, rollRarity, generateCard determinism
  storage/
    draft-store.test.js         # 3.0.4.6  createDraftStore with memoryStorage / controllableStorage
  fixtures/
    dreams.js                   # 3.0.4.2  minimal frozen records (modern, legacy {mood}, no details, duplicate id)
  helpers/
    timezones.js                # 3.0.4.2  runInTimeZone(zone, fn, options): child process with verified offsets
```

- File names follow the existing `kebab-case.test.js` convention. `npm test` already discovers
  `tests/**/*.test.js`, so **no package-script change is required**. `package.json` is not
  modified in Phase 3.0.4. The optional `test:dreams` command is deferred to Phase 3.0.5 (owner
  decision 7).
- `fixtures/` and `helpers/timezones.js` are not `*.test.js` files and are never run as suites.
- Every new helper gets a self-test in `tests/helpers/helpers.test.js`, as Phase 3.0.3 did.
- Fixtures are fictional, deep-frozen and built with explicit rarities. They never call
  `generateCard` with a real random roll. Records are built with plain literals so a test never
  depends on another module's output by accident.
- No new dependencies. Everything uses `node:test`, `node:assert/strict` and
  `node:child_process`.

## 9. Roadmap and acceptance criteria

The estimates count unique **new** tests after combining duplicates and table-driving similar
cases. They are estimates, not targets.

| Subphase | Scope (checks) | New files | Fixtures and helpers | Est. new tests |
|---|---|---|---|---:|
| **3.0.4.2 Dates & Calendar** | 28: HR-DATES (all except 18) | `tests/dreams/dream-dates.test.js` | `tests/fixtures/dreams.js`, `tests/helpers/timezones.js` (+ self-test) | 15–18 |
| **3.0.4.3 Mood Selection** | 35: HR-MOODS-01…31, 41, 42, 45, 46 (catalogue, selection, validation, `effectiveMoods`, labels, views) | `tests/dreams/mood-selection.test.js` | fixtures | 18–22 |
| **3.0.4.4 Edit & Date Edit** | 39: HR-DEDIT-01…09, HR-EDIT (20), HR-MOODS-32…40 and 47 | `tests/dreams/dream-edit.test.js` | fixtures, `t.mock.method(Math, 'random')` | 22–26 |
| **3.0.4.5 Delete** | 9: HR-DEL-01…09 | `tests/dreams/dream-delete.test.js` | fixtures (duplicate-id record) | 6–8 |
| **3.0.4.6 Draft Storage & Recovery** | 50: HR-DRAFT (49), HR-DEDIT-10 | `tests/dreams/dream-draft.test.js`, `tests/dreams/dream-create.test.js`, `tests/storage/draft-store.test.js` | `memoryStorage`, `controllableStorage` (`hold`, `fail`), `gate`, `flush`, `waitFor`; document the two limitations in `tests/helpers/README.md` | 28–34 |
| **3.0.4.7 Card Generation & Rarity** | 21: HR-RAR (18), HR-EDIT-21, HR-MOODS-43, 44 | `tests/dreams/card-generation.test.js` | `t.mock.method(Math, 'random')` | 8–12 |
| **3.0.4.8 Final Coverage & Regression** | Reconcile all 189 rows. Mark each row's final active test. Run the manual checklist. | update `check-mapping.tsv` with an `active_test` column | — | 0–5 |
| **Total** | 182 to migrate + 5 covered + 2 deferred = 189 | 8 test files, 1 fixture, 1 helper | | **≈ 97–125** (central ≈ 110) |

After the full migration, the suite is expected to hold roughly 430–460 tests, up from 334.

### Progress

**3.0.4.2 Dates & Calendar: committed (`5a31b98`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 28 checks assigned to this subphase (20 MIGRATE, 8 REFACTOR).
  HR-DATES-18 stays ALREADY_COVERED (i18n DT1/DT2/DT4). No classification changed, and the
  totals are still 161 / 21 / 5 / 2 = 189. Each row's `existing_test` now names its test.
- **New tests:** 28 in all, in 10 new suites.
  - **`tests/dreams/dream-dates.test.js`:** 22 tests in 8 suites. DD1–DD16 run in the host
    zone with local wall-clock inputs. DZ (6 tests) re-runs the zone-sensitive checks in UTC,
    Pacific/Kiritimati, Pacific/Pago_Pago, Asia/Shanghai, America/New_York and Europe/Berlin.
  - **`tests/helpers/helpers.test.js`:** 6 tests in 2 suites. HT1–HT5 test the time-zone
    helper, and HF1 tests the fixtures.
- **Calendar-grid reference (HR-DATES-24):** independent of the production date code.
  - Day counts come from `Date.UTC(y, m, 0)`.
  - First weekdays come from a running day counter starting at 2023-01-01, a Sunday.
  - The reference is cross-checked against Sakamoto's weekday formula, anchor dates and the
    2,192-day total.
  - Each production grid is checked property by property (row count, 7 cells per row, leading
    and trailing blanks, every date once and in order), then cell by cell.
  - The historical `ok(true)` sentinel is gone.
- **Additional coverage, not counted among the 189 historical checks:**
  - EU fall-back (2026-10-25) day arithmetic and "yesterday".
  - The skipped spring-forward hour and the repeated fall-back hour.
  - 32 instants either side of local midnight and of every DST switch, compared per zone with an
    `Intl` reference.
  - All 72 grids in each of the six zones.
  - `weekdayIndex` for every day of 2023–2028 against Sakamoto's formula.
  - `addMonths` for −30…+30 months against a one-month-at-a-time reference, with frozen inputs.
  - Additional malformed keys and month-end arithmetic.
- **Mutation checks**, run on a scratch copy so production files were never edited:
  - 13 of 14 mutants are detected. These include a lost century leap rule, February always
    accepting the 29th, grid shift and padding errors, two "mutually consistent" defects
    (Sunday-first weekdays; a 31-day April), UTC instead of local components, createdAt before
    dreamDate, oldest-first ordering, DST-unsafe 24-hour arithmetic, today counted as future,
    `compareMonths` ignoring the year, and loose key formats.
  - The UTC-instead-of-local and DST-arithmetic mutants are detected only by the DZ matrix.
  - The undetected mutant (`Math.trunc` for `Math.floor` in `addMonths`) is **equivalent
    within the supported date domain**, so no test was added for it.
    - The domain is the date keys `parseKey` accepts: four-digit years 0001–9999 (`year >= 1`),
      months 1–12. The Calendar only navigates between such months.
    - `addMonths` computes `index = year * 12 + (month - 1) + n`. For any start and result month
      in the domain, `index >= 12`. `Math.trunc` and `Math.floor` are identical for every
      non-negative number.
    - They differ only when `index < 0`, which means a result before January of year 0. There,
      `index % 12` is also negative, so both versions return an invalid month anyway.
    - A test for that case would pin behaviour outside the product's domain, so none was added
      just to reach a 100 % mutation score.
- **Production defects:** none found in `dreamDates.ts` within the migrated scope. The
  both-dates-invalid fallback to today remains untested by design (Unknown Date, Phase 3.1).
- **Limitations:** the zone matrix was validated on Linux (Node 22.23.4). The owner reported
  the Windows validation of 3.0.4.2 as passed. macOS has not been run. On any platform,
  `runInTimeZone` fails loudly, rather than passing, if `TZ` or the ICU zone data is not
  honoured.

**3.0.4.3 Mood Selection: committed (`e2420cc`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 35 checks assigned to this subphase (HR-MOODS-01…31, 41, 42, 45, 46;
  all MIGRATE). No classification changed, and the totals are still 161 / 21 / 5 / 2 = 189.
  HR-MOODS-32…40 and 47 (edit) stay with 3.0.4.4, and HR-MOODS-43 and 44 (card generation) with
  3.0.4.7.
- **New tests:** `tests/dreams/mood-selection.test.js`, 22 tests (MS1–MS22) in 5 suites:
  catalogue, selection, form-versus-saved validation, stored-record reading, labels and views.
  - The expected catalogue (keys, English labels, order) is written out in the test, never
    derived from `src/data/moods.ts`.
  - `EMPTY_MOODS_ERROR` is asserted by identity. The other validation errors are only asserted
    to be errors that are not the empty-selection sentinel, so no English prose is frozen.
  - Inputs are frozen arrays and deep-frozen records (`tests/fixtures/dreams.js`, unchanged), so
    any mutation throws. Stored records are also compared before and after reading.
- **Additional coverage, not counted among the 189 historical checks:**
  - Every unselected mood refused at the limit.
  - Every mood toggled against four different selections, checking immutability and that a new
    array is returned.
  - Selection order independent of catalogue order.
  - Non-array inputs (string, null, number, array-like object).
  - Wrong-case keys.
  - Modern records whose `mood` differs from `moods`.
  - Unreadable modern moods falling back to the stored mood value.
  - An empty `mood` shown as Unknown.
  - English view labels for all five newest moods.
- **Mutation checks**, run on a scratch copy (production hashes unchanged): all 16 mutants were
  detected.
  - Peaceful as the default.
  - Four moods allowed.
  - The limit replacing a mood.
  - Prepended order.
  - The final mood not removable.
  - Duplicates allowed.
  - Legacy `mood` preferred over valid `moods`.
  - An invented Peaceful.
  - An empty selection saved.
  - No cap on stored moods.
  - Order-insensitive `sameMoods`.
  - An unknown label shown as Curious.
  - Input mutation.
  - Eerie back among the visible moods.
  - A view showing Peaceful for a missing mood.
  - Unsupported moods accepted.
- **Production defects:** none found.
- **Follow-up for Phase 3.5 Legacy Cleanup:** `moodSelection.moodLabel` (English-only) appears
  unused by production code. `MoodSelector` defines its own locale-aware `moodLabel` via
  `i18n/domain.moodLabelFor`, and views use `moodLabelFor` directly. HR-MOODS-30 (MS20) still
  protects the exported function. Review it in Phase 3.5. If it is removed, update HR-MOODS-30's
  row in `check-mapping.tsv` with an explicit justification at the same time; do not simply
  delete the test.
- **Follow-up for Phase 3.1 storage integrity:** a mismatch between a record's legacy `mood` and
  its modern `moods[0]` remains a storage-integrity consideration. `effectiveMoods` reads `moods`
  and leaves the record as stored, and these tests accept that. No record is repaired or
  rewritten during this test migration.

**3.0.4.4 Edit & Date Edit: committed (`ecf08fd`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 39 checks assigned to this subphase. That is HR-DEDIT-01…09,
  HR-EDIT-01…06, 08…20 and 23, and HR-MOODS-32…40 and 47: 37 MIGRATE plus 2 REFACTOR
  (HR-DEDIT-08 and HR-EDIT-20). No classification changed, and the totals are still
  161 / 21 / 5 / 2 = 189.
- **Not migrated here:**
  - HR-EDIT-07, the list replacement, stays DEFERRED to Phase 3.1. The archived script's own
    list code is not presented as production coverage.
  - HR-EDIT-21 moves to 3.0.4.7.
  - HR-EDIT-22 is already covered.
  - HR-DEDIT-10 moves to 3.0.4.6.
- **New tests:** `tests/dreams/dream-edit.test.js`, 23 tests (DE1–DE23) in 5 suites: identity,
  card and randomness; text, title and details; artwork and presentation; date editing; mood
  editing.
  - Fixtures are the existing deep-frozen records from `tests/fixtures/dreams.js`, unchanged.
  - Every kind of edit (text, title, mood, details, date) is applied to both a legacy record and
    a full modern record.
- **Identity and card:** id and `createdAt` are equal. The card is the same object and equal to a
  snapshot field by field (title, rarity, element, symbols, glyph, interpretation).
  - **HR-EDIT-20:** `t.mock.method(Math, 'random')` (restored automatically) is installed after
    the fixtures are built. It records zero calls over 200 edits, and a sanity call proves the
    mock intercepts.
- **Artwork:**
  - The motif-freeze test first asserts that, without freezing, the edited text and title would
    derive different art (moths → door).
  - Card numbering is checked on three records with distinct `createdAt`. That includes a date
    edit that moves one dream before every other dream, so a number derived from the dream date
    would be caught.
- **Dates:**
  - Invalid keys are rejected.
  - `9999-12-31` is the stable future date.
  - A fixed past date, 2024-02-29 and a key built from `todayKey()` just before the call are
    accepted. If the call happens just after midnight, that key is yesterday's, which is still
    accepted, so the test cannot flake.
  - No clock mocking, no signature change.
- **Details:** an edit without a `details` property keeps the details. A supplied `details`
  object is the complete editable state, as documented on `DreamEdit` in `src/data/types.ts`:
  editable fields it omits or empties are removed, unknown keys are kept, `lucid: false` is kept,
  and the property disappears when nothing remains.
- **Mood edits:** use the shared validator (`assertValidMoods`); the empty selection is
  identified by `EMPTY_MOODS_ERROR`. A caller-owned mood array is mutated after the edit to prove
  the stored copy is independent.
- **Mutation checks**, run on a scratch copy (deleted afterwards; production hashes unchanged):
  all 25 mutants were detected.
  - Changed id.
  - Replaced `createdAt`.
  - Card replaced by an equal copy.
  - Card regenerated.
  - Rarity re-rolled.
  - Artwork not frozen.
  - Frozen motif lost on a later edit.
  - `dreamDate` ignored.
  - `dreamDate` added to legacy records.
  - Invalid dates accepted.
  - Future dates accepted.
  - Primary mood not updated.
  - Invalid moods accepted.
  - Original record mutated.
  - Caller mood array kept by reference.
  - Unknown detail keys deleted.
  - Cleared fields kept.
  - `lucid: false` dropped.
  - Empty details object kept.
  - Title not trimmed.
  - Title not removed.
  - Text not trimmed.
  - Invalid stored motif honoured.
  - Card numbers by dream date.
  - Omitted details cleared.
- **Discovered defect: Phase 3.1 follow-up, reported and not fixed.**
  - **Current behaviour:**
    - `motifFor` ignores an invalid stored `motif` and derives valid artwork from the text.
    - `applyDreamEdit` treats any truthy `motif` as already frozen, so it keeps an invalid one.
    - Editing the text can therefore change the displayed artwork, for example from moths before
      the edit to door after it.

    Only corrupt or foreign stored data is affected. The tests assert neither behaviour, so the
    defect is not encoded as a requirement.
  - **Proposed acceptance criteria for the future repair:**
    - Preserve valid stored motifs.
    - When the stored motif is invalid, preserve the valid artwork that was actually displayed
      before the edit.
    - Do not rewrite unrelated historical records.
    - Preserve the dream's id, `createdAt` and card content.
    - Add focused regression tests with the repair.

    The exact repair policy is subject to Phase 3.1 design and owner approval.
- **Limitation:** `applyDreamEdit` has no injectable clock, so the exact today/tomorrow edge is
  covered only by `isFutureKey(key, now)` in the dates suite (HR-DATES-12).
- **Planning note, not an implementation requirement:** the owner is considering replacing the
  personal Dream Card's random rarity with a Dream Classification System (Dream Types) in a
  future phase. Dream Gallery would keep its own rarity, and existing stored dreams and cards
  would be preserved. Until such a change is approved, these tests protect the current rarity
  behaviour: rarity rolled once and never re-rolled by an edit. An approved change would come
  with matching production-code and test updates, for example to HR-EDIT-02/20 and the 3.0.4.7
  rarity checks.

**3.0.4.5 Delete: committed (`92a6e34`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 9 checks assigned to this subphase (HR-DEL-01…09, all MIGRATE). No
  classification changed, and the totals are still 161 / 21 / 5 / 2 = 189. HR-DEL-10 stays
  DEFERRED to Phase 3.1/3.2, with its row unchanged; the archived script's copied loader is not
  migrated.
- **New tests:** `tests/dreams/dream-delete.test.js`, 9 tests (DL1–DL9) in 3 suites. They call
  the real `removeDream` and `toDreamViews` on five deep-frozen fixture dreams with known
  rarities (2 common, 1 rare, 1 epic, 1 legendary): a legacy record, a stored motif, details,
  dream dates.
  - Expected survivor lists and rarity counts are written out explicitly, not computed with the
    deletion code.
  - Deleting the first, middle and last record is checked.
  - Survivors are compared by id: same object, same serialised record, and the same displayed
    rarity, artwork, element, title, text, emotions, date and details.
  - The displayed card number is deliberately not asserted. It follows recording order, so
    deleting an earlier dream renumbers later ones, which is current behaviour.
- **Invalid and repeated deletion:**
  - Unknown ids (including a different case and a leading space), an empty id, an empty
    collection and an already deleted id all throw.
  - The collection is unchanged afterwards.
  - Error text is not asserted.
  - An empty-id request also throws when a malformed record has an empty id. This protects the
    explicit guard in `removeDream`, which a mutation check showed was otherwise untested.
- **Duplicate ids:** this is defensive behaviour for malformed data, not an endorsement of
  duplicate ids. Exactly one of two records sharing an id is removed. The remaining one is one of
  the original objects, unchanged, and unrelated records stay in order. Which twin is removed is
  deliberately not specified. Duplicate validation and recovery belong to Phase 3.1.
- **Final record:** deleting the only dream returns `[]`, which serialises as `"[]"`, and the
  input is unchanged. This is the pure result only; it says nothing about persistence, restart
  behaviour or AsyncStorage durability (HR-DEL-10a, Phase 3.1).
- **Mutation checks**, run on a scratch copy (deleted afterwards; production hashes unchanged):
  10 of 12 mutants were detected.
  - **Detected:**
    - Wrong record deleted.
    - Every duplicate deleted.
    - An extra neighbour deleted.
    - Input changed in place.
    - Survivors reordered.
    - Survivors replaced by copies.
    - Survivor cards replaced by copies.
    - Unknown id silently succeeding.
    - The old list returned after deleting the final record.
    - The empty-id guard removed (caught after the assertion above was added).
  - **Not detected, accepted by the owner:**
    - Deleting the last duplicate instead of the first is outside the approved behavioural
      contract. That contract requires exactly one matching record to be removed and unrelated
      records to stay unchanged, which DL8 enforces; which of the two twins goes is not part of
      it.
    - Returning `slice(1)` for a valid one-record deletion is equivalent. It yields the same new
      empty array, and the missing-id and unknown-id validation stays intact (DL6, DL7).
    - No assertions were added just to raise the mutation score.
- **Production defects:** none found in `removeDream`.
- **Still deferred:** pure deletion logic is covered here; storage integration is not.
  HR-DEL-10a/b and the Phase 3.1/3.2 requirements are in section 9.
  - **Phase 3.1:**
    - Persist the empty collection after the final dream is deleted.
    - Recover persisted empty collections as empty.
    - Handle storage write failures, with safe retry.
    - Never restore deleted records after a restart.
    - Validate and recover duplicate ids.
    - Never fall back destructively after a storage read or parse failure.
    - Test all of this against the real storage or repository code.
  - **Phase 3.2:**
    - New installations start with an empty collection.
    - Previously saved sample dreams are preserved unchanged.
  - The invalid-motif defect (3.0.4.4) also stays deferred to Phase 3.1. The Dream Classification
    System remains a planning note only.

**3.0.4.6 Draft Storage & Recovery: committed (`23ddb99`, async cleanup follow-up `6777144`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 50 checks assigned to this subphase: HR-DRAFT-01, 03…05, 07…51 and
  HR-DEDIT-10. That is 44 MIGRATE plus 6 REFACTOR: HR-DRAFT-38, 39, 40, 47 and 48 (timer-based
  originals) and HR-DEDIT-10 (stale copied rule). No classification changed, and the totals are
  still 161 / 21 / 5 / 2 = 189. HR-DRAFT-02 and 06 stay ALREADY_COVERED (dictation D10) and were
  not duplicated.
- **New tests:** 38 in 10 suites, against the 28–34 estimate.

  | File | Tests | Suites | Covers |
  |---|---:|---:|---|
  | `tests/dreams/dream-draft.test.js` | 16 (DF1–DF16) | 4 | defaults and meaningful content; serialisation and parsing; the recovery preview; committing unconfirmed input and building the new-dream input |
  | `tests/dreams/dream-create.test.js` | 9 (DC1–DC9) | 2 | `newDreamError`; `createDreamRecord`; `findByDraftId` |
  | `tests/storage/draft-store.test.js` | 13 (DS1–DS13) | 4 | ordering; ownership and unreadable drafts; storage failures; reconciliation |

  Fixtures are local draft objects plus the existing `tests/fixtures/dreams.js`, unchanged. No
  shared helper was changed or added.
- **Draft model:**
  - Expected objects are written out: the blank form, a full round-trip including version,
    draftId and updatedAt, and the documented defaults for older drafts.
  - All 13 archived malformed drafts are invalid with their exact raw text. Invalid JSON, a
    non-object and an unsupported version are told apart by reason, and the other cases are
    malformed fields.
  - Only `null` or `undefined` is "no draft"; an empty stored string is invalid.
  - The preview checks title preference, `isTitle`, the English mode labels and 90-character
    truncation. Timestamp formatting is not frozen; PR5 covers it.
- **Creation:**
  - The Record form defaults to yesterday. `createDreamRecord` defaults an omitted `dreamDate` to
    the local date of the explicit `now`, keeps today and past dates, and throws
    `DreamValidationError` for future or invalid dates (HR-DEDIT-10, against the real function).
  - `Math.random` is mocked with `t.mock.method`, installed after the fixtures are built and
    restored automatically.
    - A valid creation rolls rarity exactly once.
    - An idempotent retry and a refused creation make zero calls.
    - A sanity call proves the mock intercepts.
  - Single and triple id collisions get the first free id.
  - `findByDraftId` never matches a missing or empty draftId.
- **Draft store, all deterministic:**
  - Every test uses its own `controllableStorage` and store, and has a 5-second bound.
  - In-flight writes are forced with `hold` and `await h.reached`; nothing waits on a timer.
  - Operations that stay outstanding while assertions run (DS2–DS5) are tracked by a local
    `scenario()`; cleanup releases holds even if an assertion fails (see Asynchronous safety).
  - Every started operation is awaited, and every test ends with `pending() === 0` and the
    unrelated `dream-oasis:dreams:v1` value unchanged.
  - Each scenario checks outcomes, the storage call log and the final stored values:
    - S1: immediate saves coalesce, and so do saves behind a held write.
    - S2 and S3: a discard during an in-flight save completes the in-flight write, cancels the
      queued save, removes the owned draft, and nothing recreates it; a new draft then saves.
    - S10: `cancelPending` cancels queued saves without any storage call, while an in-flight
      save still completes.
    - S11: a newer save is never overwritten.
  - **Store contract:** a `load()` requested meanwhile reads after the queued writes. This
    assertion was added after a mutation check showed the documented contract was otherwise
    untested.
- **Ownership and corruption:**
  - `removeIfOwned` keeps another draftId's draft, removes its own, and reports a missing draft as
    `removed` without calling `removeItem` (the current contract).
  - Unreadable drafts are never removed, even an unsupported-version draft with a matching
    draftId.
  - `load` returns `invalid` with the exact raw text.
  - `backupInvalid` copies the exact raw text to `dream-oasis:new-dream-draft:unreadable` without
    touching the draft slot. Overwriting an existing backup is deliberately not asserted
    (Phase 3.1).
- **Failures**, using `controllableStorage.fail`:
  - A failed save rejects, keeps the previous draft and does not poison the queue: the next save
    and load work.
  - A failed read rejects instead of reporting "no draft", in both `load` and `removeIfOwned`.
    This is additional coverage, not one of the 189.
  - A failed removal rejects, and a later cleanup succeeds.
  - These follow the fake's failure-before-mutation model. They do not prove AsyncStorage
    atomicity or crash durability.
- **Reconciliation (S12–S14)**, with the real functions only (`createDraftStore`,
  `createDreamRecord`, `buildDreamInput`, `commitPending`, `findByDraftId`):
  - A dream is committed, and the draft cleanup then fails.
  - The stale draft is still readable and is recognised as committed.
  - A retried save returns the committed dream and list unchanged: no duplicate, no new rarity
    roll, the original id, card and rarity kept.
  - Cleanup then removes the stale draft.
  - **Coverage boundary:** this exercises cooperating domain functions and the injected store. It
    does not prove that DreamsContext, the Record screen or `useDreamDraft` recover safely on a
    device.
- **Asynchronous safety:**
  - Every async test uses its own storage and store, and has a 5-second bound.
  - **Tracked operations (DS2–DS5).** Operations started before they are awaited go through a
    local `scenario(t, s)` in `tests/storage/draft-store.test.js` (no shared helper).
    - `track(promise)` attaches a rejection handler at once, so an early failure never becomes an
      unhandled rejection. It returns the same promise, so the test's own `await` still sees, and
      fails on, any unexpected rejection.
    - Its `t.after` cleanup runs even after a failed assertion. It first releases every hold, then
      waits until every tracked operation has settled.
    - Cleanup waits at most 2 s. If an operation has not settled by then, cleanup stops waiting,
      fails the test and writes a diagnostic such as
      "cleanup: 1 of 3 tracked operations did not settle within 2000 ms". This does not forcibly
      end the unresolved operation; the test simply stops waiting for it.
    - The cleanup timer is cleared as soon as the operations settle, so it never keeps the
      process alive after a normal run.
  - Operations in the other tests are awaited where they are started. Expected rejections are
    consumed immediately with `assert.rejects`.
  - **Failure-path verification (follow-up review, Linux):** a scratch copy injected failing
    assertions before `h.release()` in DS2, DS3 and DS5, and made DS5's early `load()` reject.
    - On the committed `23ddb99` version, the DS5 rejection surfaced after the test had ended
      ("generated asynchronous activity after the test ended").
    - With `scenario()`, exactly the three injected failures were reported, with no after-test
      activity, unhandled rejection or unsettled operation; the other 10 tests passed.
    - An unexpected rejection of a tracked operation still fails its test.
    - With a store whose removal never settles, cleanup stopped waiting after 2 s and reported
      the diagnostic above; the run ended after about 2.5 s instead of hanging.
    - The 40 mutants re-run after the change gave identical results: 39 of 40 detected, with D11
      the accepted equivalent survivor.
    - Repeated runs after the change (Linux only): the storage suite passed 50/50 runs, and 20/20
      runs under the coarse (Windows-like) timer simulator.
  - `pending() === 0` is asserted only after every started operation has settled.
  - If a broken store never reaches a held operation, the run cannot hang. Node ends it as soon
    as the event loop drains, reporting a failure and cancelling the rest of the file; this was
    checked with a store that never writes. Otherwise the 5-second test timeout applies.
- **Repeated asynchronous runs (Linux only; not Windows or macOS):**
  - The storage suite passed 100/100 runs.
  - The three new suites passed 30/30 runs under the archived coarse (~15.6 ms, Windows-like)
    timer simulator, and 20/20 runs concurrently.
  - There were no unhandled rejections or unfinished holds.
- **Mutation checks**, run on a scratch copy (deleted afterwards; production hashes unchanged):
  - Each mutant was first loaded to rule out a broken setup, and runs were time-bounded. There
    were no broken or hanging mutants.
  - 39 of 40 mutants were detected across `dreamDraft.ts` (16), `dreamCreate.ts` (10) and
    `draftStore.ts` (14). They include:
    - wrong default date or mood;
    - unconfirmed People or Tags lost;
    - malformed drafts accepted;
    - Detailed values dropped;
    - invalid saves allowed;
    - duplicate dreams, rarity re-rolled and ids reused;
    - coalescing, queued cancellation and save queueing removed;
    - another draft or a corrupt draft deleted;
    - backup content altered or misplaced;
    - the queue poisoned;
    - failed saves or removals reported as success;
    - `cancelPending` doing nothing;
    - `load` not waiting for queued writes.
  - **Not detected, equivalent:** D11. In `addEntries`, the helper behind `commitPending`
    (`src/utils/dreamDraft.ts`), the duplicate check
    `if (!next.some((x) => x.toLowerCase() === label.toLowerCase())) next.push(label);` was changed
    to `if (!next.includes(label)) next.push(label);`.
    - **Why it is equivalent:** the line before canonicalises the label:
      `label = [...next, ...known].find((x) => x.toLowerCase() === value.toLowerCase()) ?? value`.
      Because `next` comes first, whenever `next` holds a case-insensitive duplicate, `label` *is*
      that exact string, so `includes` is true exactly when the case-insensitive check is. When
      `next` holds no such entry, neither check finds `label`, since `label` and `value` differ
      only in case.
    - **Proof:** an exhaustive comparison of the original and the mutant over 52,983 small
      inputs found no difference.
    - **The lookup is still tested:** making the lookup case-sensitive (D17), ignoring the
      known-label list (D18) or both (D19) are each detected by DF13. These were extra
      confirmation runs, not part of the 40.
  - **Validity of the results:**
    - The counts come from the final run only. An earlier run, in which DS5 failed against
      unmodified code because the test parsed a `getItem` log entry, was discarded and the test
      corrected.
    - DS5 passes against unmodified code and detects the `load()`-bypasses-the-queue mutant (S13).
    - No mutant was broken or hung, and the restored copy passed 38/38 before it was deleted.
- **Production defects:** none newly found in these modules.
- **Phase 3.1 follow-ups, still open:**
  - Storage read failures and the blocked application state.
  - A Retry for draft loading.
  - Preserving and recovering unreadable draft data.
  - The single backup key, which a second unreadable draft would overwrite.
  - Handling `kept` or failed draft cleanup results.
  - Permanent-save failure and reconciliation in the real app flow.
  - Duplicate-id validation.
  - Real application storage integration.
  - The invalid stored motif.

**3.0.4.7 Card Generation & Rarity: committed (`7831010`), reviewed and validated on Windows by the owner.**

- **Migrated checks:** all 21 checks assigned to this subphase: HR-RAR-01…18, HR-EDIT-21 and
  HR-MOODS-43/44. That is 16 MIGRATE plus 5 REFACTOR (HR-RAR-12…16, the random originals). No
  classification changed, and the totals are still 161 / 21 / 5 / 2 = 189.
  - HR-RAR-19 stays ALREADY_COVERED by i18n PR1, PR4 and LZ3. The archived tautological JSON
    round-trip is not migrated.
  - **All 182 MIGRATE and REFACTOR checks now have an active test mapping.** The final
    reconciliation of all 189 rows belongs to 3.0.4.8.
- **New tests:** `tests/dreams/card-generation.test.js`, 7 tests (CG1–CG7) in 2 suites. They call
  the real `RARITY_ODDS`, `rollRarity` and `generateCard`. Expected values are written out; no
  count or boundary is derived from `RARITY_ODDS`.
  - **CG1, the canonical table test:** HR-RAR-01/02, HR-EDIT-21 and HR-MOODS-44 in one place. It
    checks the exact ordered table (common 50, rare 32, epic 14, legendary 4), the sum of exactly
    100, and each rarity exactly once.
  - **CG2, boundaries:** all nine archived inputs through the injected random source, each with
    exactly one call to it. Input 1 is the defensive floating-point guard, not an ordinary
    `Math.random` output. No new requirement is added for negative, NaN or other unsupported
    values.
  - **CG3, distribution:** the 10,000 inputs `k / 10000` give exactly 5,000 / 3,200 / 1,400 /
    400, totalling 10,000. This replaces the archived 1,000,000-roll statistical check. It
    verifies the algorithm's interval mapping, not the statistical quality of `Math.random`.
  - **CG4 and CG5, independent rolls (HR-RAR-16):**
    - `t.mock.method(Math, 'random')` (restored automatically) forces common, rare, epic and
      legendary for the same text and mood, with exactly one roll per card.
    - Three different text/mood pairs receive the same forced rarity.
  - **CG6, deterministic content (HR-RAR-17, HR-MOODS-43, canonical):**
    - For three inputs (including the newest mood, helpless), the precondition is that four
      different rarities were rolled.
    - The title, element, glyph, symbols and Reflection are then identical across those cards,
      and each card has exactly six fields.
    - The six-field check protects the *current* card shape only. It is not a restriction on a
      future, authorized schema or product change, which would update this assertion with the
      production code.
  - **CG7, existing generation rules (HR-RAR-18):** these are kept proportionate. The English
    Reflection prose is not frozen, and nothing about interpretation quality is asserted.
    - The archived example gives The Flight Reverie, Air, its glyph and symbols in text order.
    - Eerie and anxious dreams get a Whisper title.
    - Symbols are deduplicated and capped at three.
    - With no recognised symbol, the fallback is Mystery / Spirit.
    - With too little text, the title is Unnamed Dream.
- **Mutation checks**, run on a scratch copy (deleted afterwards; production hash unchanged):
  - Each mutant was first loaded to rule out a broken setup, and runs were time-bounded. There
    were no broken or hanging mutants.
  - All 20 mutants were detected:
    - The table altered.
    - A boundary moved.
    - An inclusive comparison.
    - The floating-point guard removed.
    - Always the same rarity.
    - The injected source ignored.
    - The source called twice.
    - Rarity derived from the text.
    - Two rolls per card.
    - The glyph or the Reflection varying with rarity.
    - The Flight title or Air element broken.
    - The Whisper rule broken.
    - Four symbols allowed.
    - No deduplication.
    - The fallback element changed.
    - The table reordered.
    - The roll scaled to 0–99.
    - The Unnamed Dream fallback changed.
- **Repeated runs (Linux only):** the card-generation suite passed 30/30 runs.
- **Coverage boundary:** these are pure generation tests. They do not prove persistence,
  migration safety or real storage behaviour.
  - Stored rarity is protected by i18n PR1/PR4/LZ3, the edit tests (HR-EDIT-02/20), the creation
    tests (HR-DRAFT-33/34) and the reconciliation test (HR-DRAFT-49…51).
  - Real storage integration remains Phase 3.1.
- **Production defects:** none found.
- **Future direction (planning only):** a possible Dream Classification System (Dream Types) for
  personal Dream Cards, with Dream Gallery keeping a separate rarity system. If it is approved,
  `generateCard`, `RARITY_ODDS` and the affected tests must change together: CG1–CG6, HR-EDIT-02/20
  and the creation and reconciliation rarity assertions. Existing stored rarity fields must be
  preserved.

**3.0.4.8 Final Coverage & Regression: audit complete, awaiting owner approval to commit.**

- **Reconciliation:** all 189 checks reconciled (161 / 21 / 5 / 2), with no reclassification.
  - All 182 MIGRATE and REFACTOR checks were verified against the assertions in their referenced
    tests.
  - The 5 ALREADY_COVERED checks were re-confirmed.
  - The 2 DEFER checks keep their acceptance criteria.
- **New column:** `active_test` (column 15) records the verified reference for each check.
- **One traceability nit, corrected in documentation:** HR-DATES-15's active test is DD8. DZ also
  re-checks the value, but under its HR-DATES-14 message.
- **New documents:**
  - `final-regression-report.md`: reconciliation, evidence, test inventory, mutation summary,
    integrity, limitations, outstanding requirements and the recommended completion status.
  - `manual-regression-checklist.md`: 31 manual scenarios, all NOT RUN, BLOCKED or DEFERRED;
    device validation is scheduled from Phase 3.0.8.
- **Scope:** no test, helper, production or archive file changed.

**Implementation order and rationale:**

1. **3.0.4.2** comes first because it creates the shared fixture and the time-zone runner, which
   later subphases reuse.
2. **3.0.4.3** comes before edit, because edit asserts mood shapes.
3. **3.0.4.4** comes before delete, because both use view invariants.
4. **3.0.4.6** depends on the storage-helper limitations being documented first.
5. **3.0.4.7** comes last, because it owns the canonical odds and determinism tests that
   3.0.4.4 cross-references (HR-EDIT-20 uses the same `Math.random` mock pattern).

**Acceptance criteria. Every subphase:**

- Each check in scope maps to at least one assertion whose message starts with its `HR-…` ID.
- Each new test fails when the behaviour it protects is deliberately broken. Mutation-check at
  least one assertion per test group by temporarily editing a **copy** of the logic or by
  injecting inputs; never by committing production changes.
- No `sleep`, no real `Math.random` in an assertion path, and no host-TZ dependence. Every
  storage test ends with `pending() === 0`.
- Production code, archived scripts, dependencies and package scripts are unchanged. The storage
  keys are unchanged.
- `npm test`, `test:voice` (269), `test:i18n` (54), `typecheck`, `lint`,
  `npx eslint tests --max-warnings 0` and `git diff --check` all pass. There are no skipped or
  todo tests. The previous total plus the new tests equals the new total.
- `check-mapping.tsv` stays at 189 rows. Only the `target`/`existing_test` notes change, and
  only when a subphase completes.

**Additional criteria per subphase:**

- **3.0.4.2:** the time-zone matrix covers UTC, UTC+14, UTC−11, Shanghai and two DST zones. The
  72-grid test fails on a single wrong grid. Effective-date tests follow owner decision 2, use
  valid `createdAt` values only, and assert nothing about the both-invalid case.
- **3.0.4.3:** `EMPTY_MOODS_ERROR` is asserted by identity. Legacy `{mood}` records read
  correctly.
- **3.0.4.4:** a zero-`Math.random`-calls assertion covers edits. Legacy records are not
  rewritten. Future-date rejection uses stable inputs (`'9999-12-31'`), with no clock mocking
  and no signature change.
- **3.0.4.5:** nothing about the loader or samples is asserted (Phase 3.1/3.2).
- **3.0.4.6:** none of S1, S2, S10 or S11 uses a timer. The reconciliation checks (S12–S14) use
  `fail('removeItem')`. The two `controllableStorage` limitations are documented.
- **3.0.4.7:** exact boundaries plus the exact 10,000-value distribution are tested. There are no
  statistical assertions.
- **3.0.4.8:** the 189 rows reconcile, and the deferred rows (HR-EDIT-07, HR-DEL-10a/b) are
  re-listed for Phase 3.1/3.2 with the criteria below.

### Deferred checks: future acceptance criteria

| Check | Phase | The future test must |
|---|---|---|
| **HR-EDIT-07** (edit replaces, never duplicates) | 3.1 | Drive the **real** application list or repository implementation: `DreamsContext.updateDream`, or the repository it is extracted into, with injected storage. It must not use a copied list function. Assert that the edited record keeps its position, the count is unchanged, no id appears twice, id, `createdAt` and card are kept, and the persisted list equals the in-memory list. A failed write leaves both unchanged. |
| **HR-DEL-10a** (persisted `"[]"` stays empty) | 3.1 | Load a stored `"[]"` through the real loader. Assert an empty collection, no write, and no reseeding. A later add writes exactly one record. |
| **HR-DEL-10b** (missing key) | 3.2 | Assert that a missing key loads an empty collection and writes nothing destructive. Assert that a stored list containing the former sample dreams loads byte-for-byte unchanged (ids, cards, dates, rarity) and is never deleted, regenerated or relabelled. |
| Read or parse failure (related to HR-DEL-10, not a historical check) | 3.1 | Assert that the app is blocked with a localized error and Retry. No mutation or destructive write occurs, persisted data is unchanged, and Retry recovers once the read succeeds. |

## 10. Risks

| Risk | Mitigation |
|---|---|
| Migrated tests freeze a known defect (the read-failure fallback) | That fallback is not asserted. HR-DEL-10 and HR-EDIT-07 are deferred. |
| Tests encode the current `createdAt`-based stats | No stats tests in Phase 3.0.4. They are written with the Phase 3.4 change (owner decision 1). |
| A test freezes "invalid timestamps resolve to today" | No such assertion. Fixtures keep `createdAt` valid, and Unknown Date is designed in Phase 3.1. |
| Time-zone tests pass vacuously on a UTC CI or container | The child-process matrix sets `TZ` explicitly, so the host zone is irrelevant. |
| Windows timer granularity (≈ 15.6 ms) breaks timing tests | There are no timing-based tests. The archived `coarse-timers.js` can be used for an audit. |
| Validation runs only in the Linux container | Results are reported as Linux results. Windows and macOS runs are the owner's. |
| Combined tests hide which historical check failed | Assertion messages carry the `HR-…` IDs. |
| The `applyDreamEdit` today/tomorrow edge is untested through that function | Accepted limitation (owner decision 6: no experimental `mock.timers`, which prints an ExperimentalWarning on Node 22.23.4). The edge is covered by `isFutureKey(key, now)`. |
| Fixture drift from real stored shapes | Fixtures mirror `seed.js` and the `Dream` type. Legacy shapes come from the historical scripts. |

## 11. Owner decisions and remaining questions

### Decisions recorded on 8 December 2026

| # | Decision | Effect on this plan |
|---|---|---|
| 1 | **Dream statistics:** Night Streak uses the effective dream date; same-date dreams count as one streak day; a streak may end yesterday; Last 7 Days is today plus the previous six local calendar dates, never a rolling 168-hour window; the dream count counts records; the seven-day indicators count distinct dates. "This Week" is renamed "Last 7 Days", with consistent Chinese localization. | Implemented and tested in **Phase 3.4**, not during migration. No `dreamStats` tests in Phase 3.0.4. |
| 2 | **Effective dream date:** a valid stored `dreamDate`, otherwise the local date of a valid `createdAt`. If both are invalid, the proposed Unknown Date applies: preserve the record, never fabricate today, exclude it from date-based statistics, and allow later recovery. | The `DATE_PLAN` checks are migrated with valid `createdAt` values. Nothing asserts that invalid timestamps resolve to today. `effectiveDreamDate` and its callers are unchanged. The recovery interface is designed in Phase 3.1. |
| 3 | **Default record date:** yesterday stays the default; today and earlier valid dates remain selectable; future dates are never allowed. | HR-DRAFT-01 is migrated as approved. No production change. |
| 4 | **Storage read failure:** distinguish missing data from failures; no samples and no empty replacement; block the app and all mutations and destructive writes; show a localized error with Retry; preserve the persisted data. | Phase 3.1 implementation and tests. Defines HR-DEL-10a and HR-EDIT-07 acceptance. |
| 5 | **Sample dreams:** new installs start empty; persisted samples are never deleted, regenerated, relabelled or changed (ids, cards, dates, rarity). | Phase 3.2. Defines HR-DEL-10b acceptance. LZ1 (sample-text insertion, a separate feature) is revised only where the approved Phase 3.2 changes affect it. |
| 6 | **Clock mocking:** no experimental Node clock mocking in Phase 3.0.4. Prefer explicit `now`, fixed dates, deterministic fixtures, time-zone child processes and stable past/future inputs. No signature changes. | Applied in section 6 and to HR-DEDIT-08. The remaining limitations are documented. |
| 7 | **Unified commands:** the optional `test:dreams` is deferred to Phase 3.0.5. `package.json` is not changed in Phase 3.0.4. | `npm test` discovery is used. |

### Remaining unresolved design questions

1. **Unknown Date (Phase 3.1).** How is a record with no valid date shown, and where (Collection,
   Calendar, card detail)? How does the user correct it, and is a corrected date written as
   `dreamDate` only, leaving `createdAt` untouched?
2. **Blocked-load state (Phase 3.1).** The exact screen, its copy in both languages, and its
   Retry behaviour. Is there any escape hatch (for example export) while the app is blocked? How
   are read failures and parse failures (corrupt JSON, non-array data) told apart in the message?
3. **Repository extraction (Phase 3.1).** Will the list and loader logic move out of
   `DreamsContext` into a testable repository module? HR-EDIT-07 and HR-DEL-10a are best tested
   against that module.
4. **"Last 7 Days" Chinese wording (Phase 3.4).** The exact catalogue term (for example 最近 7 天
   or 近七天) and its CJK layout.
5. **Future E2E tooling.** Whether the preserved Playwright scenarios become automated E2E
   (and with which tool on a development build), or remain a manual device checklist.
6. **Sample identification (Phase 3.2).** No relabelling is allowed. Should the code still
   recognise former sample ids at all, or treat them exactly like user dreams? The default
   assumption is exactly like user dreams.
