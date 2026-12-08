# Historical regression scripts (preserved, not active)

These scripts were written and run during earlier milestones in temporary cloud sessions and were
never part of the repository. They are preserved here, unchanged except where noted, so they are
not lost when a session container is reclaimed (Phase 3.0.2).

**They are not active tests.** They are outside `tests/`, and the nine Node scripts were renamed from
`*-test.js` to `*.regression.js` so that neither `npm test` (`tests/**/*.test.js`) nor a bare
`node --test` (whose default patterns include `*-test.js`) picks them up. Reviewing, deduplicating
and migrating the meaningful checks into `node:test` suites is Phase 3.0.4 (Historical Regression
Recovery); until then, treat them as reference material.

## Review notes
- Privacy: no e-mail addresses, names, credentials or tokens. The only machine-specific path (a
  screenshot path in `playwright/dbg.js`) was replaced with `dbg.png`; that is the only content change.
- All dream fixtures (`node/seed.js`, `playwright/cal-seed.js`) are fictional.
- Hashes: the SHA-256 column is the hash of the **original** file as found in the session, before
  renaming. Every preserved file is byte-identical to its original except `playwright/dbg.js`
  (screenshot path sanitized): its original hash is in the table, and the preserved file's own
  hash is `eadca23d7cceed559a9fc3aea38ace141a7ae4fe2f3a44484b4ba6e50271aeb7`.
- The Node scripts locate the project through `process.cwd()`: run them from the repository root.
- Not preserved: build logs, export bundles, downloaded packages and screenshots from those
  sessions (artifacts, not tests). Earlier sessions' scratchpads are no longer accessible.

## Running (reference only)
From the repository root. Five scripts take no arguments; `delete` needs the **absolute** path of
its fixture (it `require`s the argument as given) and `rarity` needs the path of
`src/utils/generateCard.ts`. Each prints `ok …` per check (`dates` only with `VERBOSE=1`), `FAIL …`
on failure and ends with `ALL PASSED` (rarity: its last check), exiting non-zero on failure.

| Script | Command | Result (Dec 8, 2026) |
|---|---|---|
| draft | `node docs/historical-regression/node/draft.regression.js` | exit 0, 51 checks |
| moods | `node docs/historical-regression/node/moods.regression.js` | exit 0, 47 checks |
| edit | `node docs/historical-regression/node/edit.regression.js` | exit 0, 23 checks |
| date-edit | `node docs/historical-regression/node/date-edit.regression.js` | exit 0, 10 checks |
| dates | `VERBOSE=1 node docs/historical-regression/node/dates.regression.js` (also with `TZ=Pacific/Kiritimati`, `TZ=Pacific/Pago_Pago`) | exit 0, 29 checks in each time zone |
| delete | `node docs/historical-regression/node/delete.regression.js "$PWD/docs/historical-regression/node/seed.js"` | exit 0, 10 checks |
| rarity | `node docs/historical-regression/node/rarity.regression.js src/utils/generateCard.ts` | exit 0, 19 checks |

Total: 189 checks, all passing, on `fix/production-cleanup` at `4b7bf27` (Linux, Node 22.23.4).
`speech` and `voice` are obsolete and fail (see the manifest). The `VAR=value command` form is for
bash/zsh; in Windows PowerShell set `$env:VERBOSE=1` first.

## Manifest
| Original name | Preserved as | Kind | What it covers | Status | SHA-256 (original) |
|---|---|---|---|---|---|
| `draft-test.js` | `node/draft.regression.js` | Node regression | Drafts: schema, parsing, previews, ordered draft writes, recovery, idempotent creation (draftStore, dreamDraft, dreamCreate, dreamDates) | runs: 51 checks pass | `9f10b0badf854e85…` |
| `moods-test.js` | `node/moods.regression.js` | Node regression | 1–3 ordered moods, legacy `mood`, toggle rules, mood labels, edited views (moodSelection, moods, dreamEdit, dreamView, generateCard) | runs: 47 checks pass | `12fc98140595fdc6…` |
| `edit-test.js` | `node/edit.regression.js` | Node regression | Edit Dream: legacy records, motif freezing, stored record never mutated (dreamEdit, dreamView, generateCard) | runs: 23 checks pass | `a1e5aa3d979314d6…` |
| `date-edit-test.js` | `node/date-edit.regression.js` | Node regression | Dream date on create/edit: valid non-future date rule, calendar day (dreamDates, dreamEdit, dreamView) | runs: 10 checks pass | `858045046e8dd879…` |
| `dates-test.js` | `node/dates.regression.js` | Node regression | Date keys: strict parsing, arithmetic, month grid, time-zone robustness (dreamDates) | runs: 29 checks pass (shown with VERBOSE=1; run also with TZ=Pacific/Kiritimati and TZ=Pacific/Pago_Pago) | `12d1e2a07032dfac…` |
| `delete-test.js` | `node/delete.regression.js` | Node regression | Delete: removal, card numbering, stored "[]" vs missing key loads samples (dreamDelete, dreamView) | runs: 10 checks pass (fixture path must be absolute) | `5f4264da1ae1c700…` |
| `rarity-test.js` | `node/rarity.regression.js` | Node regression | Rarity odds over 1,000,000 rolls, stored rarity never re-rolled (generateCard) | runs: 19 checks pass | `22dd9d69a8fb0d1a…` |
| `speech-test.js` | `node/speech.regression.js` | Node regression — OBSOLETE | expo-speech-recognition prototype (`src/speech/`), parked in a stash, never on main | fails: src/speech no longer exists | `25e8f9685b3e71ac…` |
| `voice-test.js` | `node/voice.regression.js` | Node regression — OBSOLETE | Milestone 1 voice checks (catalog, model manager); superseded by tests/voice/models.test.js | fails: uses the removed Base Q5_1 model | `b277a59bf222a791…` |
| `seed.js` | `node/seed.js` | Fixture | Seven sample dreams (fictional) for delete-test and the Playwright scripts | — | `8f597c8fa186440b…` |
| `cal-e2e.js` | `playwright/cal-e2e.js` | Playwright (web export) | Dream Calendar flows | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `10b20509cf3ad53b…` |
| `delete-e2e.js` | `playwright/delete-e2e.js` | Playwright (web export) | Delete flows | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `c03fb34b8a98d5af…` |
| `dialog-e2e.js` | `playwright/dialog-e2e.js` | Playwright (web export) | Dialogs | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `9dccfaaf9606fd90…` |
| `draft-e2e.js` | `playwright/draft-e2e.js` | Playwright (web export) | Draft auto-save and recovery | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `4712f47ce71d77e1…` |
| `drafts-e2e.js` | `playwright/drafts-e2e.js` | Playwright (web export) | Draft list/preview | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `5f5014d323c1b8f5…` |
| `edit-e2e.js` | `playwright/edit-e2e.js` | Playwright (web export) | Edit Dream | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `4bab293983b2b183…` |
| `moods-e2e.js` | `playwright/moods-e2e.js` | Playwright (web export) | Mood selection | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `0efd6f082bc2ae75…` |
| `refine-e2e.js` | `playwright/refine-e2e.js` | Playwright (web export) | UI refinement pass | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `a8fb3d9807de9531…` |
| `moods-shot.js` | `playwright/moods-shot.js` | Playwright (web export) | Mood screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `e0f58594f6fd6a13…` |
| `picker-shot.js` | `playwright/picker-shot.js` | Playwright (web export) | Date picker screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `503bc8545e315ea7…` |
| `shoot.js` | `playwright/shoot.js` | Playwright (web export) | Screen screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `c78ac014729836f8…` |
| `native.js` | `playwright/native.js` | Playwright (web export) | Scripted screenshots (steps from argv) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `da9a48b0fa57ee9a…` |
| `native2.js` | `playwright/native2.js` | Playwright (web export) | Scripted screenshots (variant) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `c8366a2c90b0236c…` |
| `dbg.js` | `playwright/dbg.js` | Playwright (web export) | Debug snippet (output path sanitized) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `93c0988f18ab27eb…` |
| `dbg-edit.js` | `playwright/dbg-edit.js` | Playwright (web export) | Debug snippet (Edit) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `1ba1a2768dac0133…` |
| `dbg-b14.js` | `playwright/dbg-b14.js` | Playwright (web export) | Debug snippet (Record) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | `c1e8b5980ecdbd38…` |
| `serve.js` | `playwright/serve.js` | Tool | Static file server for a web export (Playwright target) | — | `37e043bc16f7febd…` |
| `cal-seed.js` | `playwright/cal-seed.js` | Fixture | Calendar fixtures (America/Los_Angeles, legacy record without dreamDate) | — | `dcb33036c5fc182a…` |
| `coarse-timers.js` | `tools/coarse-timers.js` | Tool | Simulates Windows ~15.6 ms timer granularity for flakiness audits (--require) | — | `5cf4f9a877fea97b…` |
| `re.js` | `tools/re.js` | Scratch | Unicode regex experiment (punctuation stripping, Han script); not a check | — | `1b0bef845a47096e…` |
| `phase3-baseline-tests.tsv` | `baseline-323-tests.tsv` | Baseline | Phase 3.0.1 snapshot: file and name of all 323 tests (sorted) | — | `9c5832048e9638cd…` |

Totals: 7 active Node regression scripts with 189 checks (not 189 unique new tests — they overlap
with each other and with `tests/`), 2 obsolete Node scripts, 16 Playwright scripts (8 end-to-end
flows, 3 screenshot scripts, 2 scripted-screenshot helpers, 3 debug snippets), 2 fixtures, 2 tools,
1 scratch snippet and the 323-test baseline snapshot.
