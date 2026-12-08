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
- Hashes: *Original SHA-256* is the hash of the file exactly as found in the session, before
  renaming; *Preserved SHA-256* is the hash of the file in this folder. They are equal for 30 files
  (`identical`); only `playwright/dbg.js` differs (`sanitized`: one screenshot path replaced). The
  original copies were re-hashed on December 8, 2026 and still match the hashes recorded when they
  were preserved. `SHA256SUMS` lists the preserved hashes for verification (this README is not
  included, as it is the manifest itself): `sha256sum -c SHA256SUMS` (Linux),
  `shasum -a 256 -c SHA256SUMS` (macOS), or compare `Get-FileHash -Algorithm SHA256` (Windows),
  run inside `docs/historical-regression/`.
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
| Original name | Preserved as | Kind | What it covers | Status | Content | Original SHA-256 | Preserved SHA-256 |
|---|---|---|---|---|---|---|---|
| `draft-test.js` | `node/draft.regression.js` | Node regression | Drafts: schema, parsing, previews, ordered draft writes, recovery, idempotent creation (draftStore, dreamDraft, dreamCreate, dreamDates) | runs: 51 checks pass | identical | `9f10b0badf854e85b5d4dfe8133d004562321cb3d52ead30d4c1b6d379f5546a` | `9f10b0badf854e85b5d4dfe8133d004562321cb3d52ead30d4c1b6d379f5546a` |
| `moods-test.js` | `node/moods.regression.js` | Node regression | 1–3 ordered moods, legacy `mood`, toggle rules, mood labels, edited views (moodSelection, moods, dreamEdit, dreamView, generateCard) | runs: 47 checks pass | identical | `12fc98140595fdc6ee055f115d27e694f337deec7b7e81b310a65bfa46cca3bf` | `12fc98140595fdc6ee055f115d27e694f337deec7b7e81b310a65bfa46cca3bf` |
| `edit-test.js` | `node/edit.regression.js` | Node regression | Edit Dream: legacy records, motif freezing, stored record never mutated (dreamEdit, dreamView, generateCard) | runs: 23 checks pass | identical | `a1e5aa3d979314d605c8a912da4428bde8f34ff51fc1f9599135c2feb004b4fc` | `a1e5aa3d979314d605c8a912da4428bde8f34ff51fc1f9599135c2feb004b4fc` |
| `date-edit-test.js` | `node/date-edit.regression.js` | Node regression | Dream date on create/edit: valid non-future date rule, calendar day (dreamDates, dreamEdit, dreamView) | runs: 10 checks pass | identical | `858045046e8dd87928975870bf6bfc550a2ac3c73939b137e18c2dd8de410157` | `858045046e8dd87928975870bf6bfc550a2ac3c73939b137e18c2dd8de410157` |
| `dates-test.js` | `node/dates.regression.js` | Node regression | Date keys: strict parsing, arithmetic, month grid, time-zone robustness (dreamDates) | runs: 29 checks pass (shown with VERBOSE=1; run also with TZ=Pacific/Kiritimati and TZ=Pacific/Pago_Pago) | identical | `12d1e2a07032dfac220871430f03346d237d1d02db7fb16af9fc44c2fbbc4643` | `12d1e2a07032dfac220871430f03346d237d1d02db7fb16af9fc44c2fbbc4643` |
| `delete-test.js` | `node/delete.regression.js` | Node regression | Delete: removal, card numbering, stored "[]" vs missing key loads samples (dreamDelete, dreamView) | runs: 10 checks pass (fixture path must be absolute) | identical | `5f4264da1ae1c700f131c3daa5455ee8b733da2b93ab34a13694c2cd77a4dbde` | `5f4264da1ae1c700f131c3daa5455ee8b733da2b93ab34a13694c2cd77a4dbde` |
| `rarity-test.js` | `node/rarity.regression.js` | Node regression | Rarity odds over 1,000,000 rolls, stored rarity never re-rolled (generateCard) | runs: 19 checks pass | identical | `22dd9d69a8fb0d1abbae015e2789558a1164347a69b68948af0f97483db19a3f` | `22dd9d69a8fb0d1abbae015e2789558a1164347a69b68948af0f97483db19a3f` |
| `speech-test.js` | `node/speech.regression.js` | Node regression — OBSOLETE | expo-speech-recognition prototype (`src/speech/`), parked in a stash, never on main | fails: src/speech no longer exists | identical | `25e8f9685b3e71ac93d2273f2d9d7a89b7aeaec83127565791643f3f6754e175` | `25e8f9685b3e71ac93d2273f2d9d7a89b7aeaec83127565791643f3f6754e175` |
| `voice-test.js` | `node/voice.regression.js` | Node regression — OBSOLETE | Milestone 1 voice checks (catalog, model manager); superseded by tests/voice/models.test.js | fails: uses the removed Base Q5_1 model | identical | `b277a59bf222a791f6dd66d66c270d2d746fddf05a8423dc8b3af5dac19e27f0` | `b277a59bf222a791f6dd66d66c270d2d746fddf05a8423dc8b3af5dac19e27f0` |
| `seed.js` | `node/seed.js` | Fixture | Seven sample dreams (fictional) for delete-test and the Playwright scripts | — | identical | `8f597c8fa186440b1e9a8dcb7e0f85455da1ca70e2b7d731d93a6bd04a5fd9d5` | `8f597c8fa186440b1e9a8dcb7e0f85455da1ca70e2b7d731d93a6bd04a5fd9d5` |
| `cal-e2e.js` | `playwright/cal-e2e.js` | Playwright (web export) | Dream Calendar flows | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `10b20509cf3ad53bee4f83bf87f8f31fcb273f22ba1506030c407127eef3ad46` | `10b20509cf3ad53bee4f83bf87f8f31fcb273f22ba1506030c407127eef3ad46` |
| `delete-e2e.js` | `playwright/delete-e2e.js` | Playwright (web export) | Delete flows | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `c03fb34b8a98d5afb9f15bae4291ea449ef5dcdf8c92dd8a7efae4db291f7706` | `c03fb34b8a98d5afb9f15bae4291ea449ef5dcdf8c92dd8a7efae4db291f7706` |
| `dialog-e2e.js` | `playwright/dialog-e2e.js` | Playwright (web export) | Dialogs | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `9dccfaaf9606fd90f762268e4295d30ed148bf944a1636742b5f2ae645c5d46d` | `9dccfaaf9606fd90f762268e4295d30ed148bf944a1636742b5f2ae645c5d46d` |
| `draft-e2e.js` | `playwright/draft-e2e.js` | Playwright (web export) | Draft auto-save and recovery | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `4712f47ce71d77e18d3118bb353734b5f8b686721c56f8a7832ec40bb08feaca` | `4712f47ce71d77e18d3118bb353734b5f8b686721c56f8a7832ec40bb08feaca` |
| `drafts-e2e.js` | `playwright/drafts-e2e.js` | Playwright (web export) | Draft list/preview | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `5f5014d323c1b8f5453d75acb134cbc7be12ee4e0e5a8585367aa121816475e0` | `5f5014d323c1b8f5453d75acb134cbc7be12ee4e0e5a8585367aa121816475e0` |
| `edit-e2e.js` | `playwright/edit-e2e.js` | Playwright (web export) | Edit Dream | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `4bab293983b2b1838f748b21b12e40a5c544fb5293ab09f107df43a1094631d6` | `4bab293983b2b1838f748b21b12e40a5c544fb5293ab09f107df43a1094631d6` |
| `moods-e2e.js` | `playwright/moods-e2e.js` | Playwright (web export) | Mood selection | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `0efd6f082bc2ae75acaf424dd4444737939278723aa86296e8685bbae5735e71` | `0efd6f082bc2ae75acaf424dd4444737939278723aa86296e8685bbae5735e71` |
| `refine-e2e.js` | `playwright/refine-e2e.js` | Playwright (web export) | UI refinement pass | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `a8fb3d9807de9531938febb396aec433feade1bf5391bd0ed0e3cf35ec3be62e` | `a8fb3d9807de9531938febb396aec433feade1bf5391bd0ed0e3cf35ec3be62e` |
| `moods-shot.js` | `playwright/moods-shot.js` | Playwright (web export) | Mood screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `e0f58594f6fd6a13d899ef1ccfc62bccfe9f419e81c045f625c35eafce61319e` | `e0f58594f6fd6a13d899ef1ccfc62bccfe9f419e81c045f625c35eafce61319e` |
| `picker-shot.js` | `playwright/picker-shot.js` | Playwright (web export) | Date picker screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `503bc8545e315ea737b42a386e07ab6411e76fb49c0121943726a662a3a09e11` | `503bc8545e315ea737b42a386e07ab6411e76fb49c0121943726a662a3a09e11` |
| `shoot.js` | `playwright/shoot.js` | Playwright (web export) | Screen screenshots | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `c78ac014729836f8142b37af912dc92ec30db8274510fbf5ee992f98b47f1bce` | `c78ac014729836f8142b37af912dc92ec30db8274510fbf5ee992f98b47f1bce` |
| `native.js` | `playwright/native.js` | Playwright (web export) | Scripted screenshots (steps from argv) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `da9a48b0fa57ee9a47eeb355f5794426ae3399087a87de829dbb09d4719d312e` | `da9a48b0fa57ee9a47eeb355f5794426ae3399087a87de829dbb09d4719d312e` |
| `native2.js` | `playwright/native2.js` | Playwright (web export) | Scripted screenshots (variant) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `c8366a2c90b0236c1f43d393ad312f276b97daa79a883af59233d77cd556ca88` | `c8366a2c90b0236c1f43d393ad312f276b97daa79a883af59233d77cd556ca88` |
| `dbg.js` | `playwright/dbg.js` | Playwright (web export) | Debug snippet (output path sanitized) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | sanitized | `93c0988f18ab27eb83257d7f44df691d32a4ed565a4a54393da7f96bb2f9e5be` | `eadca23d7cceed559a9fc3aea38ace141a7ae4fe2f3a44484b4ba6e50271aeb7` |
| `dbg-edit.js` | `playwright/dbg-edit.js` | Playwright (web export) | Debug snippet (Edit) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `1ba1a2768dac013372d1528bab47a93d739ddd726baf90eb925f89446d1057f3` | `1ba1a2768dac013372d1528bab47a93d739ddd726baf90eb925f89446d1057f3` |
| `dbg-b14.js` | `playwright/dbg-b14.js` | Playwright (web export) | Debug snippet (Record) | not run: needs a web export served on localhost:8770 and Playwright; written for the November 2026 UI | identical | `c1e8b5980ecdbd38f79f09f3c3362cf80160fe3bfdf247378c2e2e07fa1b2c70` | `c1e8b5980ecdbd38f79f09f3c3362cf80160fe3bfdf247378c2e2e07fa1b2c70` |
| `serve.js` | `playwright/serve.js` | Tool | Static file server for a web export (Playwright target) | — | identical | `37e043bc16f7febdaa9b99080ad9ade28b2d6512dad2087ff40dad6a3cf6a0df` | `37e043bc16f7febdaa9b99080ad9ade28b2d6512dad2087ff40dad6a3cf6a0df` |
| `cal-seed.js` | `playwright/cal-seed.js` | Fixture | Calendar fixtures (America/Los_Angeles, legacy record without dreamDate) | — | identical | `dcb33036c5fc182a0ba2e1b1a55e6216aaba8842e07e13c4b349851c7812cc94` | `dcb33036c5fc182a0ba2e1b1a55e6216aaba8842e07e13c4b349851c7812cc94` |
| `coarse-timers.js` | `tools/coarse-timers.js` | Tool | Simulates Windows ~15.6 ms timer granularity for flakiness audits (--require) | — | identical | `5cf4f9a877fea97b03a8793f7f847a25154c9e6f281c339437ed1a50e4a48b0a` | `5cf4f9a877fea97b03a8793f7f847a25154c9e6f281c339437ed1a50e4a48b0a` |
| `re.js` | `tools/re.js` | Scratch | Unicode regex experiment (punctuation stripping, Han script); not a check | — | identical | `1b0bef845a47096e967299d11df8c1e9a4dfaa04b1abf3d09f42c20afb578658` | `1b0bef845a47096e967299d11df8c1e9a4dfaa04b1abf3d09f42c20afb578658` |
| `phase3-baseline-tests.tsv` | `baseline-323-tests.tsv` | Baseline | Phase 3.0.1 snapshot: file and name of all 323 tests (sorted) | — | identical | `9c5832048e9638cd7020b176da6b92ec1394502328752d452357c983f45b2188` | `9c5832048e9638cd7020b176da6b92ec1394502328752d452357c983f45b2188` |

Totals: 7 active Node regression scripts with 189 checks (not 189 unique new tests — they overlap
with each other and with `tests/`), 2 obsolete Node scripts, 16 Playwright scripts (8 end-to-end
flows, 3 screenshot scripts, 2 scripted-screenshot helpers, 3 debug snippets), 2 fixtures, 2 tools,
1 scratch snippet and the 323-test baseline snapshot.
