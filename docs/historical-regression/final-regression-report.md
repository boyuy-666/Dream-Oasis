# Historical regression migration: final report (Phase 3.0.4.8)

Audit date: 11 December 2026 · Branch `fix/production-cleanup` · audited HEAD `7831010` · `main`
`4b7bf27`

This report closes Phase 3.0.4, the migration of the archived Node regression checks into the
active `node:test` suite. It summarises the result, the verification evidence, the outstanding
limitations and what the next phases inherit. The implementation history, with per-subphase
detail, stays in `migration-plan.md`. The per-check record is `check-mapping.tsv`. The manual
scenarios are in `manual-regression-checklist.md`.

**Status:** the historical automated-test migration is complete. All 182 MIGRATE/REFACTOR
checks have verified active tests, the 5 ALREADY_COVERED checks are still covered, and the 2
deferred checks are scheduled. This is **not** native application acceptance: the consolidated
macOS and iPhone validation is scheduled for later (from Phase 3.0.8), and no device result is
claimed here.

## 1. Environment and evidence

| Item | Value |
|---|---|
| Automated runs in this audit | Linux container, Node.js 22.23.4, npm 10.9.9 |
| Windows | Owner-confirmed passes for 3.0.4.2–3.0.4.7, including the 3.0.4.6 async follow-up. No new Windows run was made for this documentation-only audit. |
| macOS / iPhone | Not run in Phase 3.0.4. Scheduled from Phase 3.0.8. |

Phase 3.0.4 commits, all reviewed and accepted by the owner:

| Subphase | Commit | Added |
|---|---|---|
| 3.0.4.1 audit and mapping | `92fe49b` | `check-mapping.tsv`, `migration-plan.md` |
| 3.0.4.2 dates and calendar | `5a31b98` | 22 tests and 8 suites; 6 helper tests and 2 suites; fixtures; time-zone helper |
| 3.0.4.3 mood selection | `e2420cc` | 22 tests, 5 suites |
| 3.0.4.4 edit and date edit | `ecf08fd` | 23 tests, 5 suites |
| 3.0.4.5 delete | `92a6e34` | 9 tests, 3 suites |
| 3.0.4.6 drafts and creation | `23ddb99` | 38 tests, 10 suites |
| 3.0.4.6 async cleanup follow-up | `6777144` | tracked, bounded cleanup in DS2–DS5 (no new tests) |
| 3.0.4.7 card generation and rarity | `7831010` | 7 tests, 2 suites |
| **Total** | | **127 tests, 35 suites** (334 → 461 tests, 68 → 103 suites) |

## 2. Reconciliation of the 189 historical checks

| Script | Checks | MIGRATE | REFACTOR | ALREADY_COVERED | DEFER |
|---|---:|---:|---:|---:|---:|
| `dates.regression.js` | 29 | 20 | 8 | 1 | 0 |
| `date-edit.regression.js` | 10 | 8 | 2 | 0 | 0 |
| `edit.regression.js` | 23 | 20 | 1 | 1 | 1 |
| `delete.regression.js` | 10 | 9 | 0 | 0 | 1 |
| `rarity.regression.js` | 19 | 13 | 5 | 1 | 0 |
| `moods.regression.js` | 47 | 47 | 0 | 0 | 0 |
| `draft.regression.js` | 51 | 44 | 5 | 2 | 0 |
| **Total** | **189** | **161** | **21** | **5** | **2** |

- **IDs and fields:** all 189 original IDs are present and unique. Each row has all 15 fields
  filled, and no check has disappeared. No classification was changed by this audit, or at any
  point after 3.0.4.1.
- **New `active_test` column** (column 15, added in 3.0.4.8): the verified active test or tests
  for each check, as `<test file> <test ids>`.
  - For ALREADY_COVERED rows, the existing tests that already cover the check.
  - For the two DEFER rows, the deferred status and the future phase; no test is invented.
  - The older `existing_test` column keeps the implementation history (which subphase added the
    test, and earlier partial coverage). `active_test` is the current, audited reference.

## 3. Verification of the 182 migrated checks

Verification went beyond grepping for IDs. For every MIGRATE/REFACTOR row:

1. The referenced test file exists, and every referenced test id (for example `DD8`, `DS13`, or
   the six `DZ` zone tests) exists in it.
2. The body of each referenced test was extracted, and the check's HR ID was confirmed to label
   an actual assertion: an `assert.*` message, the message line of a multi-line assertion, or a
   case table feeding `${id}` into assertion messages. A test title alone was not accepted.
3. All 182 rows were then read side by side: the recorded behaviour, next to the assertion
   messages that carry the ID. The assertions protect the mapped behaviour in every row.
4. Combined and parameterised tests stay individually traceable. Every combined test carries
   each historical ID in its own assertion messages: for example, CG1 carries HR-RAR-02,
   HR-EDIT-21 and HR-MOODS-44; DE1 carries HR-EDIT-01, HR-DEDIT-03 and HR-MOODS-34; DF3 has one
   case per HR-DRAFT-07…16.

Result: 182 of 182 verified. The per-file split of the 182 rows (each row counted under its
primary test file) is:

| Test file | Checks |
|---|---:|
| `dream-dates.test.js` | 28 |
| `mood-selection.test.js` | 35 |
| `dream-edit.test.js` | 39 |
| `dream-delete.test.js` | 9 |
| `dream-draft.test.js` | 27 |
| `dream-create.test.js` | 9 |
| `draft-store.test.js` | 14 |
| `card-generation.test.js` | 21 |

**One traceability discrepancy, corrected in documentation only.** HR-DATES-15 ("a valid stored
dreamDate wins") is fully covered by DD8, whose assertions carry HR-DATES-15. Its mapping also
named the DZ time-zone matrix. DZ does check the same value in all six zones, but under its
HR-DATES-14 assertion message. `active_test` for HR-DATES-15 therefore names DD8 and notes the
DZ re-check. Adding "HR-DATES-15" to that DZ message would be a test change and needs separate
approval; it is optional, since coverage is unaffected.

## 4. The five ALREADY_COVERED checks

Each was re-read in the current tests. No replacement test is needed.

| ID | Active coverage | Assertion |
|---|---|---|
| HR-DATES-18 (long/weekday formats) | `tests/i18n/i18n.test.js` DT1, DT2, DT4 | DT2 `formatKeyWeekday('2026-11-17') === 'Tuesday, November 17'`; DT1 `formatKeyLong('2026-12-01', locale)`; DT4 `'December 1, 2026'` in every zone |
| HR-EDIT-22 (generation works) | `tests/i18n/i18n.test.js` LZ1, DV2 | LZ1 `RARITIES.includes(card.rarity)` from `generateCard`; DV2 exercises every symbol |
| HR-RAR-19 (stored rarity never re-rolled) | `tests/i18n/i18n.test.js` PR1, PR4, LZ3 | PR1 "rarity key is passed through, never re-rolled" on a frozen record; PR4 and LZ3 across locales |
| HR-DRAFT-02 (blank form not meaningful) | `tests/voice/dictation.test.js` D10 | `isMeaningful(blankFields('quick')) === false` |
| HR-DRAFT-06 (text makes it meaningful) | `tests/voice/dictation.test.js` D10 | `isMeaningful(next) === true` after dictated text |

## 5. The two deferred checks

Both keep their original classification. Their acceptance criteria are in `migration-plan.md`
section 9.

- **HR-EDIT-07 (Phase 3.1).** Test the real application list or repository implementation, not
  a copied list function. Required:
  - The edit replaces the existing record, and the count does not grow.
  - The id, `createdAt` and card are kept.
  - No duplicate is created.
  - In-memory and persisted state agree.
  - Write failures are handled safely.
- **HR-DEL-10.** One historical ID with two tracked requirements:
  - **HR-DEL-10a (Phase 3.1):**
    - Deleting the final dream persists `[]`, and a persisted `[]` loads as empty.
    - There is no reseeding.
    - Deleted dreams never return after a restart.
    - Storage failures never destructively replace user data.
  - **HR-DEL-10b (Phase 3.2):**
    - A missing key gives new installations an empty collection.
    - Saved sample dreams stay unchanged; nothing is deleted, regenerated or relabelled
      automatically.

## 6. Automated test inventory

Four different quantities are used in this project. They are not interchangeable:

- **Historical checks:** the 189 archived check messages.
- **Automated tests:** the 461 `test()` cases reported by `node --test`.
- **Suites:** the 103 `describe()` blocks.
- **Parameterised assertions:** many tests assert a table of cases. CG3 checks 10,000 inputs;
  DD12 checks 72 grids in each of six zones through DZ. Assertions are not counted as tests.

The **manual scenarios** (31, in `manual-regression-checklist.md`) are a fifth, separate count.

| Module | Files | Tests | Suites |
|---|---|---:|---:|
| Voice | 12 files in `tests/voice/` | 269 | 52 |
| i18n | `tests/i18n/i18n.test.js` | 54 | 12 |
| Helpers | `tests/helpers/helpers.test.js` | 17 | 6 |
| Dream Dates | `tests/dreams/dream-dates.test.js` | 22 | 8 |
| Mood Selection | `tests/dreams/mood-selection.test.js` | 22 | 5 |
| Dream Edit | `tests/dreams/dream-edit.test.js` | 23 | 5 |
| Dream Delete | `tests/dreams/dream-delete.test.js` | 9 | 3 |
| Dream Draft | `tests/dreams/dream-draft.test.js` | 16 | 4 |
| Dream Creation | `tests/dreams/dream-create.test.js` | 9 | 2 |
| Draft Store | `tests/storage/draft-store.test.js` | 13 | 4 |
| Card Generation | `tests/dreams/card-generation.test.js` | 7 | 2 |
| **Total** | **22 files** | **461** | **103** |

- **Discovery:** `npm test` runs `node --test "tests/**/*.test.js"` and discovers all 22 files.
  There are no `*.test.js` files outside `tests/`.
- **Support files are never run:** `tests/fixtures/dreams.js`, `tests/helpers/timezones.js` and
  the other helpers are not `*.test.js`, and HT5 asserts this.
- **Archives are excluded:** the 28 archived `.js` scripts in `docs/historical-regression/` are
  named `*.regression.js` or have plain names, and lie outside `tests/`. They are never executed
  automatically.

## 7. Test quality audit

| Property | Finding |
|---|---|
| Production code | Every new suite imports the real `@/…` modules. No business logic is copied: the archived loader and list mirrors were not migrated (HR-EDIT-07 and HR-DEL-10 are deferred). |
| Independent expected values | The values are written out: the mood catalogue, date keys, grids from an independent calendar reference, survivor lists, rarity counts, draft objects and the rarity table. |
| Randomness | None uncontrolled. Rarity uses the injected source, or `t.mock.method(Math, 'random')`, restored automatically. The million-roll and "200 cards" checks became exact deterministic tests. |
| Time zones and clock | The DZ child-process matrix checks verified offsets (UTC, UTC+14, UTC−11, Shanghai, New York, Berlin, including the DST switches). Explicit `now` is used wherever the API has one. No clock mocking (owner decision 6). |
| Isolation and fixtures | Each test builds its own deep-frozen fictional fixtures and its own storage and store. There is no shared mutable state between tests. |
| Async | Interleavings are forced with `controllableStorage.hold` and `await h.reached`; nothing waits on a sleep. Tracked operations get their rejection handlers at once. Cleanup releases holds first and is bounded at 2 s. |
| Side effects | Only in-memory storage is used. No real files, network or AsyncStorage are touched, apart from the temporary child processes of the time-zone matrix. |
| Known defects | Not frozen. These are not asserted either way: the read-failure fallback, the createdAt-based statistics, today for both-invalid dates, and the invalid-motif behaviour. |

No working test was refactored in this audit.

## 8. Mutation testing summary

These are the accepted final runs, one per subphase. Mutants were applied to a scratch copy,
never to production files. Each was load-checked first and run with a time bound; broken setups
are excluded.

| Subphase | Evaluated | Detected | Survivors (accepted) | Justification |
|---|---:|---:|---|---|
| 3.0.4.2 dates | 14 | 13 | M13 `Math.trunc` for `Math.floor` in `addMonths` | Equivalent within the supported domain (years 0001–9999): the month index is always ≥ 12, where `trunc` and `floor` agree. |
| 3.0.4.3 moods | 16 | 16 | — | — |
| 3.0.4.4 edit | 25 | 25 | — | — |
| 3.0.4.5 delete | 12 | 10 | M12 last duplicate removed instead of the first; M10 `slice(1)` for one record | M12 is outside the approved contract: exactly one matching record is removed (DL8). M10 is equivalent: same new empty array, with validation intact. |
| 3.0.4.6 drafts and creation | 40 | 39 | D11 case-sensitive duplicate check in `commitPending` | Equivalent: the label is canonicalised to the existing spelling first; an exhaustive comparison over 52,983 inputs found no difference. |
| 3.0.4.7 card generation | 20 | 20 | — | — |
| **Total** | **127** | **123** | **4** (3 equivalent, 1 outside the contract) | |

**Not counted:**
- The supplementary confirmation mutants D17–D19 in 3.0.4.6.
- The discarded first 3.0.4.6 run, in which DS5 itself was faulty.
- The re-run after the async cleanup follow-up, which was identical to the accepted run.
- The 3.0.4.5 pre-strengthening run. Its survivor (the empty-id guard) led to one added
  assertion; the final run is the one counted.

Mutation results show that these tests detect the deliberate defects tried. They do not prove
complete application correctness or line coverage, and no coverage percentage is claimed.

## 9. Production and archive integrity

- **Phase 3.0.4** (`b6f3efc..7831010`) changed only:
  - `docs/historical-regression/check-mapping.tsv` and `migration-plan.md`;
  - the new test files under `tests/dreams/` and `tests/storage/`;
  - `tests/fixtures/dreams.js` and `tests/helpers/timezones.js`;
  - additions to `tests/helpers/helpers.test.js` and `tests/helpers/README.md`.

  It made zero changes to `src/`, `app.json`, `package.json`, `package-lock.json`, `ios/`,
  `android/`, the existing voice and i18n tests, and the shared helper implementations.
- **Storage keys are unchanged:**
  - `dream-oasis:dreams:v1`
  - `dream-oasis:new-dream-draft:v1`
  - `dream-oasis:new-dream-draft:unreadable`
  - `dream-oasis:app-locale:v1`
  - `dream-oasis:voice-language:v1` (legacy)
- **Dependencies:** none changed in Phase 3.0.4.
- **The whole Phase 3 branch relative to `main`** (`4b7bf27..7831010`, before this audit) has
  three groups of change:
  - **Tests:** the test reorganisation and helpers from Phase 3.0.2 and 3.0.3 (`tests/voice/`,
    `tests/i18n/`, `tests/helpers/`), plus the Phase 3.0.4 suites, fixture and helper
    (`tests/dreams/`, `tests/storage/`, `tests/fixtures/`).
  - **Documentation:** `docs/historical-regression/` (the archive from 3.0.2 and its manifest
    from 3.0.3, then the mapping and plan from 3.0.4) and `docs/dependency-security.md`
    (3.0.2a).
  - **Two package files:** Phase 3.0.2 (`cbaaa9a`) added the `test`, `test:voice` and `test:i18n`
    scripts to `package.json`. Phase 3.0.2a (`5dbda31`) patched vulnerable transitive
    dependencies in `package-lock.json`, documented in `docs/dependency-security.md`.

  No production source (`src/`), `app.json` or native configuration changed anywhere on the
  branch. The existing voice and i18n test files were moved in 3.0.2 and adjusted to the shared
  helpers in 3.0.3; none was changed in Phase 3.0.4.
- **Archive:** `sha256sum -c SHA256SUMS` gives 31/31 OK. No archived script, fixture, tool or
  baseline has changed since the archive commit (`cbaaa9a`). The README manifest and
  `SHA256SUMS` were updated or added in the approved 3.0.3 commit (`b6f3efc`).
- **No temporary or mutation artefacts** exist in the repository. All scratch copies lived
  outside it and were deleted.

## 10. Coverage levels and limitations

| Level | Present in this suite |
|---|---|
| Unit and domain-function tests | Yes: dates, moods, edit, delete, draft model, creation, card generation |
| Injected-storage tests | Yes: `draft-store.test.js` with `controllableStorage` |
| Cooperating domain functions | Yes: DS13 reconciliation (store + creation + draft input) |
| Real application integration (DreamsContext, useDreamDraft, screens) | **No.** Phase 3.1 starts this for storage. |
| Native device | **No.** Manual checklist, from Phase 3.0.8. |
| End-to-end workflows | **No.** Manual checklist; no E2E framework is installed. |

Known limitations:
- Injected storage failures model failure-before-mutation, so fake-storage passes do not prove
  AsyncStorage atomicity or crash durability.
- A cleanup timeout stops waiting; it does not end an unresolved operation.
- `applyDreamEdit` has no injectable clock. The exact today/tomorrow edge is verified through
  `isFutureKey(key, now)`.
- The deterministic rarity distribution validates the interval mapping, not the quality of the
  random-number generator.
- The DZ time-zone matrix relies on Node's ICU zone data. It is validated on Linux and was
  owner-confirmed on Windows.

No overall code-coverage figure is claimed.

## 11. Outstanding defects and future requirements

None of these are implemented. They are not frozen by any test.

**Phase 3.1 — data storage safety**
- **Load failures:**
  - Storage read and parse failures must not trigger the destructive sample fallback that
    exists today. That fallback means a later save can overwrite the stored data.
  - Block app access and mutations while the initial load has failed, with a localized error and
    Retry.
- **Drafts:**
  - Draft loading failure and recovery, with Retry.
  - Unreadable drafts preserved.
  - The single-backup-key limitation resolved.
  - Failed or `kept` draft-cleanup results handled.
- **Saving:** permanent-save reconciliation in the real application workflow.
- **Record integrity:**
  - Duplicate-id validation and recovery.
  - Invalid stored motif handling (3.0.4.4 defect): preserve the artwork that was displayed.
  - The invalid-date / Unknown Date policy: never fabricate today.
  - Legacy `mood` versus `moods[0]` mismatches, as a storage-integrity consideration.
- **Tests:** real storage integration tests, including HR-EDIT-07 and HR-DEL-10a.

**Phase 3.2 — sample dreams**
- Empty collections for new installations.
- Previously saved sample dreams preserved unchanged.
- The separately approved confirmation before sample text replaces non-empty text.
- HR-DEL-10b.
- LZ1 protects sample-text insertion, a different feature; revise it only where the approved
  changes actually affect it.

**Phase 3.3 — voice model management**
- The planned independent Voice Model settings: download, delete and re-download.
- The fresh-device download and cancel/retry retest is in the manual checklist (MR-22).

**Phase 3.4 — statistics and functional consistency**
- Night Streak uses effective dream dates; same-day dreams count once; a streak may end
  yesterday.
- Last 7 Days is today plus the previous six local dates, never a rolling 168 hours.
- Dream counts count records; the seven-day indicators count distinct dates.
- "This Week" becomes "Last 7 Days", consistently in English and Chinese.

**Phase 3.5 — legacy cleanup**
- Review the unused `moodSelection.moodLabel` export. If it is removed, update HR-MOODS-30's
  mapping with a justification.
- Remove the legacy `voice/preferences.ts` key.

**Future product direction (planning only)**
- A possible Dream Classification System (Dream Types) for personal Dream Cards, with Dream
  Gallery keeping a separate rarity system.
- Current personal Dream Card behaviour and stored rarity are preserved.
- An authorized change must update `generateCard`, `RARITY_ODDS` and the affected tests
  together, and must keep existing user data.
- No classification, Gallery, SQLite, cloud sync or AI analysis is implemented.

## 12. Manual and E2E disposition

The 16 archived Playwright scripts were reviewed at scenario level (`migration-plan.md`
section 7). Their valuable workflows are consolidated in `manual-regression-checklist.md`:

| Group | Scenarios | Status |
|---|---:|---|
| Current functionality (MR-01…22) | 22 | 20 NOT RUN, 2 BLOCKED (need fault or timing tooling) |
| Future requirements (MR-30…38) | 9 | DEFERRED: 3.1 ×4, 3.2 ×3, 3.3 ×1, 3.4 ×1 |
| **Total** | **31** | |

- **Obsolete expectations not revived:**
  - Peaceful as the default.
  - Eerie among the visible moods.
  - "The last feeling cannot be removed".
  - English label selectors.
  - Sample reseeding.
- **Voice and localization smoke tests** reference the established acceptance documents
  (`docs/voice-recording-testing.md`, `DEVELOPMENT_PLAN.md`).

## 13. Remaining platform validation

- **Windows:** owner-confirmed for every test-code commit of Phase 3.0.4. This audit changes
  documentation only, so a Windows `npm test` re-run is optional; expect 461/461 in 103 suites.
- **macOS and iPhone:** the full manual checklist, from Phase 3.0.8. That includes a Mac
  `npm test`, which has not been run for Phase 3.0.4.

## 14. Recommendation

Mark **Phase 3.0.4 (historical automated-test migration) complete**, once this documentation is
approved and independently reviewed. Native application acceptance remains open and is tracked
by the manual checklist from Phase 3.0.8. Storage-safety work (Phase 3.1) can start from the
deferred acceptance criteria above, once approved.
