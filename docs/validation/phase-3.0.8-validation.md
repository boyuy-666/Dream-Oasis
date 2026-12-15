# Phase 3.0.8 — Final infrastructure validation

Single record for the Phase 3.0.8 validation of the Phase 3.0 testing infrastructure on
`fix/production-cleanup`: the audit, the automated and CI evidence, and the macOS, native iOS,
iPhone and Release build results reported by the owner.

| Step | Scope | Status |
|---|---|---|
| 3.0.8.1 | Infrastructure audit and validation preparation | Complete (documentation accepted by the owner, Dec 2026) |
| 3.0.8.2 | macOS automated validation and native iOS development build | Complete: all checks PASS (owner-reported, Dec 15, 2026) |
| 3.0.8.3 | iPhone manual regression (20 current scenarios) | Complete: 19 PASS, 0 FAIL, 1 NOT RUN (MR-22) (owner-reported, Dec 15, 2026) |
| 3.0.8.4 | Final validation report and documentation closure | Complete (commit `13d09ec`): approved by the owner (Dec 15, 2026) with MR-22 as an accepted exception; final independent GitHub review passed. **Phase 3.0.8 is complete** |

Rules for this document:
- A result is filled in only from a real run, with date, machine or device, and build. Nothing
  below is marked PASS without that evidence.
- macOS, Xcode, iPhone and Release build results (sections 5, 6 and 9) are **owner-reported**.
  They were executed by the owner on the owner's Mac and iPhone; Claude did not execute them.
  The owner supplied partial terminal output (quoted where used); complete logs were not supplied.
  Where the owner did not supply a detail (iOS version, exact commit, method), it is written as
  "not supplied" and is not filled in.
- Linux, CI and simulated results never stand in for macOS, Xcode or iPhone results.
- Phase 3.0.7a (Unified Test Control Center) is deferred by owner decision and is not part of
  this validation.

## 0. Final result summary (3.0.8.4)

| Area | Evidence | Result |
|---|---|---|
| Automated suite, Linux (Claude) | `npm run check`, Dec 15, 2026, at `89ab943` | 486 tests, 110 suites, 23 files, strict check passed |
| Automated suite, CI (GitHub-hosted) | [run 48894840978](https://github.com/boyuy-666/Dream-Oasis/actions/runs/48894840978) (`89ab943`); [run 49643022641](https://github.com/boyuy-666/Dream-Oasis/actions/runs/49643022641) (`0aaf663`) | Linux and Windows quality checks and the security audit: success |
| macOS automated validation (owner) | Section 5.9 | `npm ci`, `npm run check` (486 / 110 / 23), `test:tools`, native RT8: PASS |
| Native iOS development build (owner) | Section 5.9 | Xcode build, iPhone install and launch, existing data kept: PASS |
| iPhone manual regression (owner) | Section 6.9 | 19 PASS, 0 FAIL, 1 NOT RUN (MR-22, accepted exception); MR-06/MR-07 BLOCKED; MR-30…38 DEFERRED |
| Release build smoke test (owner) | Section 9 | 7/7 PASS (the automatic launch by Xcode failed; the app itself ran) |

Scenario execution coverage is 19 of the 20 current scenarios (95%); all 19 executed scenarios
passed (100%). These figures count manual scenarios. They are not code coverage and do not prove
that the app is free of defects.

## 1. Accepted baseline

| Item | Value |
|---|---|
| Repository | `boyuy-666/Dream-Oasis` |
| Branch | `fix/production-cleanup` |
| Audited commit | `89ab943ee128dd33447d1199e060cfe7813386f9` (Phase 3.0.7) |
| Phase 2 baseline (`main`) | `4b7bf279d49d8ca8c0a54ed5f3932cdf03b271c3` (Dec 7, 2026) |
| Automated tests | 486 tests, 110 suites, 23 files (Phase 2: 323) |
| Infrastructure tests | 25 (`tests/tools/`) |
| CI | Dream Oasis CI, Node.js 22.24.0, npm 10.9.9 |
| Accepted CI run | [run 48894840978](https://github.com/boyuy-666/Dream-Oasis/actions/runs/48894840978) on `89ab943` |

The branch head when the owner validated on the Mac and iPhone was `0aaf663` (Phase 3.0.8.1
documentation). The owner did not supply the `git rev-parse HEAD` output from the Mac. Every
commit from `main` (`4b7bf27`) to `0aaf663` has the same application source, `app.json` and
`tsconfig.json`. That does not make the builds identical. Phase 3.0.2a (`5dbda31`) updated four
transitive dependencies in `package-lock.json`, including `terser`, which takes part in release
bundling. Identical source does not establish identical build artifacts. The commits after
`5dbda31` change only tests, tools, npm scripts, CI and documentation.

## 2. Infrastructure audit (3.0.8.1)

Comparison: `main` (`4b7bf27`) → `fix/production-cleanup` (`89ab943`). 16 commits, 75 files.

### Commits

| Commit | Phase | Change |
|---|---|---|
| `cbaaa9a` | 3.0.2 | Test directory organization, archive of historical scripts, test discovery |
| `5dbda31` | 3.0.2a | Dependency security hotfix (lockfile only) |
| `b6f3efc` | 3.0.3 | Shared test helpers (async, storage, errors, time zones) |
| `92fe49b` | 3.0.4.1 | Historical check audit and migration plan |
| `5a31b98` | 3.0.4.2 | Dream date and calendar tests |
| `e2420cc` | 3.0.4.3 | Mood selection tests |
| `ecf08fd` | 3.0.4.4 | Dream edit and date edit tests |
| `92a6e34` | 3.0.4.5 | Dream deletion tests |
| `23ddb99` | 3.0.4.6 | Draft storage and dream creation tests |
| `6777144` | 3.0.4.6 follow-up | Settling async draft-store operations on failure |
| `7831010` | 3.0.4.7 | Card generation and rarity tests |
| `b08f2af` | 3.0.4.8 | Final historical coverage audit |
| `3bf3671` | 3.0.5 | Unified npm test commands and empty-test protection |
| `7b4e3aa` | 3.0.5 follow-up | Symbolic links refused at discovery roots |
| `3cb011c` | 3.0.6 | `npm run check`, strict result validation, runner regression tests |
| `89ab943` | 3.0.7 | GitHub Actions CI |

### Change scope

| Area | Changed in Phase 3.0? | Detail |
|---|---|---|
| Application source (`src/`) | **No** | No file changed |
| Tracked native and app configuration (`app.json`, config plugins) | **No** | `app.json` unchanged. The generated `ios/` and `android/` are gitignored, so Git does not cover them (see the note below) |
| TypeScript and ESLint configuration | **No** | `tsconfig.json`, `eslint.config.js` unchanged |
| `CLAUDE.md`, `README.md`, `THIRD_PARTY_NOTICES.md` | **No** | Unchanged |
| `package.json` | Scripts only | `test:voice` now uses the runner; added `test`, `test:i18n`, `test:dreams`, `test:storage`, `test:helpers`, `test:tools`, `lint:tests`, `lint:tools`, `check`. No dependency entries changed |
| `package-lock.json` | **Yes, 3.0.2a only** | Authorized security repair (below). No package added or removed |
| Tests | Added and reorganized | 163 tests added; the 323 Phase 2 tests kept (see below) |
| Tools | Added | `tools/run-tests.cjs`, `tools/strict-reporter.cjs` (development only, not in the app) |
| CI | Added | `.github/workflows/ci.yml` |
| Documentation | Added | `docs/historical-regression/`, `docs/dependency-security.md`, `DEVELOPMENT_PLAN.md` |

**Locally generated native projects:** `ios/` and `android/` are generated on each machine and
never committed. A Git or GitHub comparison therefore proves only that the tracked configuration
they are generated from did not change. It says nothing about the state of the owner's local
`ios/` folder on the Mac; that folder has not been independently verified. Section 5.6 checks it
read-only before building.

**Production behavior:** unchanged in the tracked repository. No application source, tracked
native configuration or app configuration changed. The only dependency change is the 3.0.2a lockfile repair. It updated four
transitive tooling packages, and none of them is a native module:

| Package | From → to | Fixes |
|---|---|---|
| `cross-spawn` | 7.0.6 → 7.1.2 | 1 critical, 2 high (Windows command injection) |
| `node-forge` | 1.4.3 → 1.4.4 | 1 low |
| `terser` | 5.51.2 → 5.51.3 | 1 moderate (used by release-bundle minification) |
| `minimatch` (dev, under `@typescript-eslint`) | 11.0.8 → 11.0.10 | 2 moderate, 1 low |

Details and the accepted `minimatch` risk: `docs/dependency-security.md`. That document lists two
open checks for this change: `npm ci` and `npx expo run:ios --device` on macOS, then an app smoke
test. Section 5 covers both.

**Phase 2 tests:**
- All 323 tests from `docs/historical-regression/baseline-323-tests.tsv` are still present. They
  were matched by file and test name on Dec 15, 2026, with none missing.
- The changes to them in 3.0.2 and 3.0.3 were moves and helper extraction only:
  - `tests/voice/register.js` and `fakes.js` moved to `tests/helpers/`.
  - `i18n.test.js` moved to `tests/i18n/`.
  - Some voice tests now use the shared storage and async helpers.

### Infrastructure components

| Component | State |
|---|---|
| Historical archive | 31 files in `docs/historical-regression/{node,playwright,tools}`; SHA256SUMS 31/31 (Dec 15, 2026). The annotated tag `archive/voice-lab` → `1266bf7` is intact |
| Historical mappings | `check-mapping.tsv`: 189 checks (161 MIGRATE, 21 REFACTOR, 5 ALREADY_COVERED, 2 DEFER). Unchanged since `b08f2af` (3.0.4.8), like the final report, migration plan and manual checklist |
| Shared test utilities | `tests/helpers/` (`async`, `storage`, `errors`, `timezones`, `fakes`, `register`), 17 tests |
| Unified test commands | `npm test` and six category commands through `tools/run-tests.cjs`. Empty or missing selections and linked roots are refused |
| Strict quality gate | `npm run check`: typecheck → lint → `lint:tests` → `lint:tools` → strict full suite. It refuses failed, cancelled, skipped and todo tests and suites, and missing, duplicate, unexpected or inconsistent summaries. A non-zero exit status always wins. Needs Node.js 22.10.0 or later |
| GitHub Actions | Dream Oasis CI: Linux and Windows quality jobs, plus an independent `npm audit --audit-level=high --include=dev` job. Actions pinned by SHA; `contents: read` |

## 3. Automated test inventory

Run on Dec 15, 2026, in a Linux container (Node.js 22.23.4, npm 10.9.9), at `89ab943`:

| Category | Command | Tests | Suites | Files | Result |
|---|---|---:|---:|---:|---|
| Voice | `npm run test:voice` | 269 | 52 | 12 | pass |
| i18n | `npm run test:i18n` | 54 | 12 | 1 | pass |
| Dreams | `npm run test:dreams` | 108 | 29 | 7 | pass |
| Storage | `npm run test:storage` | 13 | 4 | 1 | pass |
| Helpers | `npm run test:helpers` | 17 | 6 | 1 | pass |
| Tools | `npm run test:tools` | 25 | 7 | 1 | pass |
| **Total** | `npm run check` (strict) | **486** | **110** | **23** | pass |

- Failed, cancelled, skipped and todo: 0. `npm run check` exited 0 and the strict check passed.
- `git diff --check` is clean.
- No temporary test directories and no test processes were left behind.
- `npm audit --audit-level=high --include=dev`: exit 0, with 0 critical, 0 high and 6 moderate
  findings. They are `minimatch` and, newly reported, `css-what`, plus the packages that depend on
  them: `@expo/fingerprint`, `expo`, `css-select` and `react-native-svg`. They are recorded for
  Phase 3.0.9; nothing was remediated.

The counts are acceptance baselines. They are not hard-coded into any check.

**Reconciliation of the current baseline:**

| Item | Count | What it is |
|---|---:|---|
| Automated tests | 486 | 323 from Phase 2 (all still present) + 138 recovered or new domain tests (Phase 3.0.3–3.0.4) + 25 infrastructure tests |
| Suites | 110 | `describe` blocks across the 23 files |
| Active test files | 23 | `tests/**/*.test.js` run by `npm test` |
| Infrastructure tests | 25 | `tests/tools/run-tests.test.js` (RT1–RT25), included in the 486 |
| Historical checks | 189 | Archived regression-script checks, mapped in `check-mapping.tsv` (not the same unit as tests) |
| Archived files | 31 | Historical scripts in `docs/historical-regression/`, SHA256SUMS 31/31 |
| Manual scenarios | 31 | `manual-regression-checklist.md` (20 current, 2 blocked, 9 deferred) |

Test, check and scenario counts measure different things and cannot be added together. None of
them is a code-coverage percentage or proof of defect-free behavior.

## 4. CI evidence (Phase 3.0.7, accepted)

[Dream Oasis CI run 48894840978](https://github.com/boyuy-666/Dream-Oasis/actions/runs/48894840978).
Event: push to `fix/production-cleanup`. Head SHA `89ab943ee128dd33447d1199e060cfe7813386f9`.
Conclusion: **success** (Dec 11, 2026).

| Job | Runner | Result |
|---|---|---|
| Quality check (Linux) | Linux 7.0.0-1020-azure x64, Node.js v22.24.0, npm 10.9.9 | `npm ci` 780 packages; `npm run check` 486/486, 110 suites, 0 failed, cancelled, skipped or todo; strict check passed |
| Quality check (Windows) | Windows_NT 10.0.26100 x64, Node.js v22.24.0, npm 10.9.9 | `npm ci` 777 packages; `npm run check` 486/486, 110 suites, 0 failed, cancelled, skipped or todo; strict check passed. RT6 and RT7 passed with real junctions. RT8 ran its native file symbolic link check (hosted runners allow it), so the Windows EPERM fallback did not run |
| Dependency security audit | Linux, Node.js v22.24.0 | Exit 0: 6 moderate, 0 high, 0 critical |

The owner accepted this run after independent review.

## 5. macOS automated validation and native iOS build (3.0.8.2)

For the owner's Mac and connected iPhone. (The 3.0.8.1 draft assumed an Intel MacBook; the
validation Mac is Apple silicon, `arm64`; see 5.9.) The steps follow the accepted workflow in
`README.md` ("macOS — build and install on the iPhone"). The Mac compiles; Metro can run on the
Mac or on Windows.

**Do not do any of these in this phase:**
- `npx expo prebuild --clean`;
- deleting `ios/`, `Pods/` or derived data;
- reinstalling CocoaPods;
- uninstalling the app or deleting its data.

If a step fails, stop, record the exact output in the evidence table, and wait for a reviewed
fix.

### 5.1 Repository and commit

```bash
cd ~/path/to/Dream-Oasis
```
```bash
git status
```
Expected: no modified or untracked files that Git tracks. `ios/` and `android/` are ignored. If
anything is modified, stop and ask: do not stash, reset or delete it.
```bash
git branch --show-current
```
```bash
git fetch origin
```
If the branch already exists locally:
```bash
git switch fix/production-cleanup
```
If it does not:
```bash
git switch -c fix/production-cleanup --track origin/fix/production-cleanup
```
Then:
```bash
git merge --ff-only origin/fix/production-cleanup
```
```bash
git rev-parse HEAD
```
Expected: the commit named in the owner's approval (`89ab943` plus this documentation commit). A
non-fast-forward error means local commits exist: stop and report it.

### 5.2 Tool versions

```bash
sw_vers
```
```bash
uname -m
```
```bash
xcodebuild -version
```
```bash
xcode-select -p
```
```bash
node -v
```
```bash
npm -v
```
```bash
pod --version
```

**Node.js requirement on the Mac:** at least 22.13.0, on the Node.js 22 line; **22.24.0
recommended**, the same as CI. The reasons:
- The locked Expo and React Native packages declare Node.js `^22.13.0` (or 24.3+).
- Strict mode needs 22.10.0 or later.
- 22.24.0 is the current Node.js 22 security release used by CI.

If `node -v` is older, update Node.js 22 with the installer you used before. (`README.md` now
states the same requirement.)

`uname -m` prints `arm64` on an Apple silicon Mac and `x86_64` on an Intel Mac. Both are
supported by this workflow; record which one was used.

### 5.3 Dependencies

Installation **is required**. The lockfile changed after Phase 2 (the 3.0.2a hotfix), so a
`node_modules` from the Phase 2 build no longer matches. To see the change:
```bash
git diff --stat 4b7bf279d49d8ca8c0a54ed5f3932cdf03b271c3 HEAD -- package-lock.json
```
Install:
```bash
npm ci
```
`npm ci` replaces `node_modules` from the committed lockfile. It does not touch `ios/`, and it
must not change `package-lock.json`. Afterwards, `git status` must still be clean.

### 5.4 Automated checks

```bash
npm run check
```
Expected: exit 0, then "strict check passed" with tests 486, suites 110, 23 test files, and
failed, cancelled, skipped and todo all 0.

```bash
npm run test:tools
```
Expected: 25/25.

```bash
node --test --test-name-pattern RT8 tests/tools/run-tests.test.js
```
Expected: the diagnostic line `native file symbolic link verification: executed and passed`.
macOS must run the native check; RT8 fails if it cannot.

### 5.5 Native development environment

- In Xcode › Settings › Accounts, the Apple ID of the free **Personal Team** is signed in.
- Connect the iPhone by cable, unlock it, and accept "Trust This Computer".
- On the iPhone, Developer Mode is on (Settings › Privacy & Security › Developer Mode).
- The iPhone is visible to Xcode:
  ```bash
  xcrun devicectl list devices
  ```
- The Mac and the iPhone are on the same Wi-Fi network, so the development build can reach Metro.

### 5.6 Build and install the development build

**Before installing**, confirm that an in-place install is safe. An in-place install normally
keeps the app's data (dreams, drafts, settings) when the app identity and signing stay
compatible. That is not guaranteed in every case, so:
1. **Bundle identifier.** The tracked configuration expects `com.dreamoasis.app`:
   ```bash
   node -e "console.log(require('./app.json').expo.ios.bundleIdentifier)"
   ```
   If the Mac already has a local `ios/` project, check it read-only. It should show
   `com.dreamoasis.app`:
   ```bash
   grep -h "PRODUCT_BUNDLE_IDENTIFIER" ios/*.xcodeproj/project.pbxproj | sort -u
   ```
   On the iPhone side, Xcode › Window › Devices and Simulators › (the iPhone) › Installed Apps
   should list Dream Oasis with the same identifier.
2. **Signing.** Use the same free Personal Team as the previous build: Xcode › Settings ›
   Accounts, and on the iPhone, Settings › General › VPN & Device Management.
3. **Preserve important data with a safe available method.** The app has no export feature. A
   local Finder backup of the iPhone (Finder › the iPhone › General › Back up all of the data on
   your iPhone to this Mac) keeps a copy. Restoring it is a last resort and is not part of this
   phase. Save any real draft as a dream first (section 6.1).
4. **Stop conditions.** Stop and report, without continuing, if Xcode or Expo:
   - asks to uninstall or delete the existing app;
   - asks to change the bundle identifier or the signing team;
   - asks to regenerate or clean the native project.

   Never delete the app, reset its storage or regenerate native directories destructively.

Then build and install:
```bash
npx expo run:ios --device
```
- Choose the connected iPhone when asked.
- Choose the same Personal Team if signing asks.
- **If the Mac already has a local `ios/` project**, it is reused. The tracked native and app
  configuration have not changed since Phase 2, so no regeneration is needed.
- **If the Mac has never created one** (or it is missing), Expo generates `ios/` from `app.json`.
  This is the normal Continuous Native Generation step, not a clean or destructive regeneration.
- The command compiles with Xcode, installs the app over the existing one, and starts Metro on the
  Mac.
- Keep the terminal open.

If the build fails, record the first error and stop. Two known cases:
- Signing or "untrusted developer": trust the developer under Settings › General › VPN & Device
  Management.
- `com.dreamoasis.app` unavailable: ask before changing it.

A rebuild is also needed whenever the 7-day Personal Team build expires.

### 5.7 Metro and first launch

- `npx expo run:ios --device` starts Metro itself.
- For later sessions without a rebuild, start Metro with:
  ```bash
  npx expo start --dev-client
  ```
  Use the Mac or Windows; if the networks differ, use `npm run tunnel`.
- Open Dream Oasis on the iPhone. If the development launcher appears, choose the Metro server.

**Launch check:**
- No red error screen.
- The Garden shows the existing dreams.
- Collection, a card, Profile › Settings › Language and Record open normally.
- The language setting is unchanged.

### 5.8 Development build versus release build

- **This phase validates the development build:** a Debug configuration, JavaScript from Metro,
  with the developer menu.
- A release build embeds a minified Hermes bundle and has no developer menu.
- **Recommended release smoke check** (still optional for acceptance; never reported as passed
  unless it was run).
  - **Why:** the 3.0.2a hotfix updated `terser`, which only takes part in release-bundle
    minification, so the release bundling path deserves a real build. The existing voice
    checklist also lists a release check (item 31).
  - **When:** only after the development-build regression (3.0.8.3) is complete, and only after
    the same pre-install checks as section 5.6 (bundle identifier, same Personal Team, data
    preserved, stop conditions).
  - **Run:**
    ```bash
    npx expo run:ios --device --configuration Release
    ```
  - **Check:**
    - the app launches with the existing dreams;
    - Speak works;
    - there is no developer menu or diagnostic screen.
  - **Install behavior:** it installs over the development build with the same bundle identifier.
    App data normally stays when identity and signing are unchanged. If Xcode or iOS asks to
    delete the app, or to change its identity, decline and stop.
  - **Restore the development build afterwards** (also needed to keep testing with Metro):
    ```bash
    npx expo run:ios --device
    ```
    Then confirm the launch check in section 5.7 again.
  - This is not a production or App Store release validation.

### 5.9 Evidence (3.0.8.2) — owner-reported, December 15, 2026

Environment (as reported by the owner):

| Item | Value |
|---|---|
| macOS | 27.0 (26A8425) |
| Architecture | `arm64` (Apple silicon) |
| Xcode | 27.2 (27B52), path `/Applications/Xcode.app/Contents/Developer` |
| Node.js / npm | 22.23.5 / 10.9.9 (meets the 22.13.0 minimum; CI uses 22.24.0) |
| CocoaPods | 1.17.0 |
| Device | iPhone 17 Pro Max (iOS version not supplied) |
| Bundle identifier | `com.dreamoasis.app` |

| Check | Result | Evidence |
|---|---|---|
| Commit (`git rev-parse HEAD`) | Not supplied | Branch head at the time: `0aaf663`; same application source and app configuration as `main`, with the 3.0.2a lockfile update (section 1) |
| Clean working tree before and after `npm ci` | Not supplied separately | See 5.10: Expo rewrote the local `tsconfig.json`; the owner inspected and restored the tracked file |
| macOS / CPU / Xcode / CocoaPods versions | Recorded | Table above |
| Node.js / npm versions | Recorded | Table above |
| `npm ci` | PASS | Owner-confirmed |
| `npm run check` (486 / 110 / 23, strict pass) | PASS | Owner-confirmed: 486 tests, 110 suites, 23 files |
| `npm run test:tools` (25/25) | PASS | Owner-confirmed |
| RT8 native diagnostic on macOS | PASS | Owner-confirmed native file symbolic link verification |
| Pre-install checks (bundle identifier, signing team, data preserved) | PASS | Bundle identifier `com.dreamoasis.app` unchanged; automatic signing with the Personal Team checked in the Xcode workspace (5.10) |
| Local `ios/` reused or generated | Not supplied | An Xcode workspace existed when signing was checked; whether it was newly generated or reused was not reported |
| `npx expo run:ios --device` build and install | PASS | After the signing check in 5.10 (the first attempt failed) |
| App launch with existing data | PASS | Owner-confirmed: launch and Metro connection; existing dreams and settings preserved |
| Recommended release smoke check (Release build) | PASS 7/7 | Section 9 |
| Development build restored after the release check | Owner-acknowledged | Exact restoration output and final `git status` not supplied |

The results above are the owner's statements. The owner supplied partial terminal output: the
xcodebuild exit code 65 and its provisioning message, the CoreDeviceError 4000 message and
Expo's `tsconfig.json` update message. Complete terminal logs were not supplied.

### 5.10 Issues encountered during validation (resolved, environment)

None of these is an application defect. They are recorded as tooling or device-environment
behavior.

| Issue | What happened | Resolution | Status |
|---|---|---|---|
| Xcode signing | The first development build failed with xcodebuild exit code 65: no provisioning profile found for `com.dreamoasis.app` | The owner opened the existing Xcode workspace and checked automatic signing, the Personal Team and the unchanged bundle identifier; the next build and installation succeeded | Resolved. The exact cause of the provisioning failure was not determined |
| Developer trust | The installed development build first required developer trust on the iPhone | The owner trusted the developer on the device; the app then connected to Metro | Resolved (expected for a Personal Team build) |
| Expo rewrites `tsconfig.json` | During native builds or startup, Expo repeatedly modified the local `tsconfig.json`: it reformatted the `paths` array and removed `.expo/types/**/*.ts` and `expo-env.d.ts` from `include`. The Release build logged again that Expo updated the `include` property | The owner inspected the change and restored the tracked file each time; subsequent validation succeeded | Known local tooling behavior. The committed `tsconfig.json` is unchanged and kept; no workaround in this phase. After a native build or `expo start`, inspect the change with `git diff -- tsconfig.json`. Restore the file (`git restore tsconfig.json`) only if the diff consists solely of the known Expo rewrite above; keep any legitimate configuration edit |
| Release build automatic launch | `npx expo run:ios --device --configuration Release` installed the app, but the automatic launch failed with CoreDeviceError 4000 (required XPC connection to remoteService unavailable) | The owner launched the installed app manually; it ran normally | Device-launch tooling error, not an app failure (section 9) |

## 6. iPhone manual regression (3.0.8.3)

Source of truth: `docs/historical-regression/manual-regression-checklist.md`. This section orders
its 20 current scenarios for one device session. IDs, preconditions, expected behavior and
language requirements come unchanged from the checklist; it remains authoritative if they differ.
The checklist itself is not edited here. Results are recorded in section 6.9.

### 6.1 Safety rules

- **Fictional data only:**
  - Create every test dream in the app, with a title starting with `TEST 3.0.8` and nonsense text.
  - Never edit, delete or move the owner's real dreams.
  - At the end, delete only the `TEST 3.0.8` dreams.
- **One draft slot:**
  - Before starting, open Record.
  - If a real draft is recovered, keep it (Continue, then save it as a dream or copy its text
    elsewhere) before any draft scenario. The draft scenarios overwrite or discard the single draft.
- **Language:** note the current language. Switch back to it at the end.
- **Destructive preconditions are not created on the owner's real data.** These scenarios are
  recorded as NOT RUN, with the reason, unless a safe precondition exists: MR-16, MR-22, and the
  clock-change variant of MR-18.
- **Session record:** note the device model, iOS version, build (Debug, commit), date and
  language before starting.

### 6.2 Record and drafts

**MR-01 Yesterday default and no future dates** — English, Chinese
- Preconditions: none.
- Actions:
  1. Open Record.
  2. Open the date picker.
  3. Try to pick tomorrow.
  4. Pick today, then an earlier date.
- Expected: the date chip starts at "Yesterday · …". Future dates cannot be confirmed, while today
  and earlier dates can. The chosen date is saved with the dream (save a `TEST 3.0.8` dream).

**MR-02 Quick and Detailed views keep every field**
- Preconditions: none.
- Actions:
  1. In Detailed, enter people, a place, tags, vividness and lucid.
  2. Switch to Quick and type text.
  3. Switch back to Detailed.
  4. Save from Quick.
- Expected: no value is lost when switching views. The saved dream keeps the detailed values even
  though it was saved from Quick.

**MR-03 Unconfirmed People and Tags are committed on save**
- Preconditions: none.
- Actions:
  1. Type "Ann, bob" in People without confirming.
  2. Type "garden" in Tags without confirming.
  3. Save.
- Expected: the dream shows Ann and bob, and the tag "Garden" with the suggested spelling.
  Case-insensitive duplicates are not added twice. The same applies on Edit Dream (check it on a
  `TEST 3.0.8` dream).

**MR-08 Saving needs at least one feeling and three characters** — English, Chinese
- Preconditions: none.
- Actions:
  1. Try to save with text and no feeling.
  2. Try to save with one feeling and two characters.
- Expected: a localized message asks for a feeling, and the short text is refused. Nothing is
  saved, and no card is created.

**MR-04 Draft auto-save and recovery after force-quit** — English, Chinese
- Preconditions: none (after the draft-slot check in 6.1).
- Actions:
  1. Type a dream with title, feelings and details.
  2. Wait a moment, then force-quit the app.
  3. Relaunch and open Record.
- Expected:
  - The recovery dialog offers the draft, with its title or excerpt, mode and time.
  - Restoring brings back every field.
  - A blank form (view switch only, or whitespace) creates no draft.

**MR-05 Discarding a draft**
- Preconditions: a recoverable `TEST 3.0.8` draft exists, for example from MR-04.
- Actions:
  1. Choose Discard in the recovery dialog, or leave Record and discard.
  2. Relaunch.
- Expected: the draft is gone and does not come back after relaunch.

### 6.3 Mood selection

**MR-09 Three-feeling limit** — English, Chinese
- Preconditions: none.
- Actions:
  1. Select three feelings.
  2. Tap a fourth.
- Expected: the fourth is refused with a short notice, and no selected feeling is replaced.

**MR-10 More expansion and ordering** — English, Chinese
- Preconditions: none.
- Actions:
  1. Open More.
  2. Select a More feeling.
  3. Collapse More.
  4. Remove the primary feeling.
- Expected:
  - Five feelings are visible and thirteen are under More, with Eerie first.
  - A hidden selection is still listed in the summary.
  - Removing the primary promotes the next feeling.
  - Order follows selection.

### 6.4 Edit and delete

Create at least three `TEST 3.0.8` dreams first; earlier scenarios already create some.

**MR-11 Edit persists and keeps the card's artwork**
- Preconditions: a saved `TEST 3.0.8` dream.
- Actions:
  1. Edit the text, title, feelings and details.
  2. Save and reopen the card.
  3. Relaunch.
- Expected:
  - Changes persist after relaunch.
  - The card artwork, rarity, card number and element are unchanged.
  - Clearing the title shows the card title.

**MR-12 Edit date with the Unsaved Changes guard** — English, Chinese
- Preconditions: a saved `TEST 3.0.8` dream.
- Actions:
  1. Change only the date.
  2. Try to leave.
  3. Choose Keep editing, then Discard, then Save.
- Expected: the guard appears. Keep editing stays; Discard leaves the old date; Save stores the new
  date. Future dates cannot be chosen.

**MR-13 Unsaved Changes dialog paths**
- Preconditions: a saved `TEST 3.0.8` dream.
- Actions:
  1. Make a change.
  2. Leave via back or swipe.
  3. Try each dialog option.
  4. Try saving with no feeling.
- Expected: each option behaves as labelled. Invalid edits show a localized validation message and
  do not save.

**MR-14 Delete confirmation and dismissal**
- Preconditions: several saved dreams; delete only a `TEST 3.0.8` dream.
- Actions:
  1. Open Delete.
  2. Dismiss with Keep, a tap outside, and back.
  3. Delete one dream.
- Expected: dismissing deletes nothing. Delete removes exactly that dream; other cards keep their
  artwork and rarity, and the filters update.
- Known limitation: card numbers follow recording order and may renumber (current behaviour).

**MR-15 A deleted dream stays deleted after relaunch**
- Preconditions: several saved dreams; delete only a `TEST 3.0.8` dream.
- Actions:
  1. Delete a dream.
  2. Force-quit and relaunch.
- Expected: the dream does not return.

**MR-16 Deleting the last dream leaves an empty collection after relaunch**
- Preconditions: exactly one saved dream.
- Actions:
  1. Delete it.
  2. Relaunch.
- Expected: the empty Garden and Collection states appear, and no samples come back.
- **Safety:** run it only if every dream on the device is fictional test data that the owner
  agrees to delete. Do not delete real dreams, and do not uninstall the app or delete its data,
  to reach "exactly one dream". Otherwise record **NOT RUN (unsafe on the owner's real data;
  needs a test device or an install holding only test dreams)**.

### 6.5 Calendar and dates

**MR-17 Calendar navigation, counts and leap day** — English, Chinese
- Preconditions: dreams on several dates, including two on one date. Create `TEST 3.0.8` dreams
  with past dates.
- Actions:
  1. Open Calendar from Collection.
  2. Move across a year boundary.
  3. Go to February 2028.
  4. Open a day with two dreams, then an empty day.
- Expected:
  - The grid is Monday-first with the right number of rows, and Feb 29 appears in 2028.
  - Day counts are correct, newest first.
  - The empty day shows the empty state.

**MR-18 Crossing midnight**
- Preconditions: Record open across midnight.
- Actions:
  1. Open Record before midnight and keep it open past midnight.
  2. Check the default date.
- Expected: the untouched default date follows the new "yesterday". A chosen date is kept.
- **Safe method:** wait for real midnight with Record open, and with the screen kept awake. No
  device setting needs to change.
- Changing the device clock is **not required**. Only if the owner chooses it (Settings › General
  › Date & Time, Set Automatically off), these rules apply:
  - no dream or draft is saved while the clock is wrong;
  - the `TEST 3.0.8` form is discarded afterwards;
  - Set Automatically is switched back on immediately after the check.
- If neither is done, record **NOT RUN (needs a real midnight crossing)**. MR-18 then remains a
  validation requirement.

### 6.6 Language and typography

**MR-19 Language switch is immediate and keeps state**
- Preconditions: a `TEST 3.0.8` draft in progress.
- Actions:
  1. Switch between English and Simplified Chinese in Profile › Settings › Language.
- Expected:
  - All UI text follows immediately, with no restart.
  - The form, draft and navigation are kept.
  - User content is shown as written.
- Limitation: also re-run the referenced Milestone 3.2 checklist in
  `docs/voice-recording-testing.md`. Its last full pass was 71/71 on Dec 2, 2026, before Phase 3.

**MR-20 Chinese typography and date formats smoke test**
- Preconditions: Chinese UI.
- Actions:
  1. Visit Garden, Record, Collection, card detail and Calendar.
- Expected: PingFang SC typography as approved, and Chinese dates (e.g. 2026年12月1日). No
  truncation regressions.
- Switch back to the original language afterwards.

### 6.7 Voice recording and model download

**MR-21 Voice recording and transcription smoke test** — English, Chinese UI
- Preconditions: Whisper model downloaded. Speak opens recording directly; if it shows the setup
  screen instead, the model is missing, so go to MR-22 first.
- Actions:
  1. Speak, then record English and Mandarin.
  2. Review the transcript and choose Add to dream.
- Expected: transcribed after recording, with Mandarin shown in Simplified characters. Add to
  dream appends a paragraph and changes nothing else.
- Use the `TEST 3.0.8` form only. Recordings are temporary and never uploaded.

**MR-22 Fresh-device model download, cancel and retry**
- Preconditions: no model on the device.
- Actions:
  1. Speak.
  2. Confirm the download, cancel it, then retry to completion.
- Expected: verified download (about 190 MB), clean cancel and a successful retry. Manual recording
  keeps working without the model.
- **Safety:**
  - The app has no model deletion yet; that is Phase 3.3.
  - Removing the model would need uninstalling the app (which loses dreams) or an iOS cache purge
    (which cannot be triggered on purpose).
  - Run it only if Speak already shows the setup screen (the model is genuinely missing), or on a
    separate test device with a fresh install. It needs internet and about 190 MB.
  - Otherwise record **NOT RUN (model present; no safe way to remove it on the owner's device)**.

### 6.8 Blocked and deferred (not run in 3.0.8.3)

All 31 checklist scenarios are accounted for:
- 20 current scenarios: sections 6.2–6.7, all NOT RUN until executed;
- 2 BLOCKED scenarios: MR-06 and MR-07;
- 9 DEFERRED scenarios: MR-30 to MR-38.

| ID | Status | Reason |
|---|---|---|
| MR-06 | BLOCKED | Timing cannot be forced reliably by hand; covered at domain level by DS13; the real-app workflow is Phase 3.1 |
| MR-07 | BLOCKED | Needs a development-only way to seed corrupt storage (storage-fault testing) |
| MR-30, MR-31, MR-32, MR-33 | DEFERRED (3.1) | Storage safety, draft load failure, invalid motif, Unknown Date |
| MR-34, MR-35, MR-36 | DEFERRED (3.2) | Sample dreams |
| MR-37 | DEFERRED (3.3) | Voice model settings |
| MR-38 | DEFERRED (3.4) | Statistics by effective date |

These are not implemented or tested here, and they do not block 3.0.8.

Also still untested on the device since Phase 1, outside the 20 scenarios:
- Japanese transcription;
- the old `dreamoasis://dev/voice-lab` deep link (it should show "Unmatched Route").

Record them separately if they are run.

### 6.9 Evidence (3.0.8.3) — owner-reported, December 15, 2026

Device: iPhone 17 Pro Max · iOS: not supplied · Build: the development build installed in 3.0.8.2
(the owner did not record the configuration per scenario) · Date: December 15, 2026 · Tester:
owner

Results are reported per scenario. The scenarios list their language requirements (column
"Languages"); per-language sub-results were not itemized separately. This was not a repetition of
the historical 71-item bilingual Milestone 3.2 checklist.

| ID | Group | Languages (checklist) | Status | Notes |
|---|---|---|---|---|
| MR-01 | Record and drafts | English, Chinese | PASS | |
| MR-02 | Record and drafts | English | PASS | |
| MR-03 | Record and drafts | English | PASS | |
| MR-08 | Record and drafts | English, Chinese | PASS | |
| MR-04 | Record and drafts | English, Chinese | PASS | |
| MR-05 | Record and drafts | English | PASS | |
| MR-09 | Mood selection | English, Chinese | PASS | |
| MR-10 | Mood selection | English, Chinese | PASS | |
| MR-11 | Edit and delete | English | PASS | |
| MR-12 | Edit and delete | English, Chinese | PASS | |
| MR-13 | Edit and delete | English | PASS | |
| MR-14 | Edit and delete | English | PASS | |
| MR-15 | Edit and delete | English | PASS | |
| MR-16 | Edit and delete | English | PASS | How the "exactly one dream" precondition was set up was not supplied |
| MR-17 | Calendar and dates | English, Chinese | PASS | |
| MR-18 | Calendar and dates | English | PASS | The method used to cross midnight (real midnight or a clock change) was not supplied |
| MR-19 | Language and typography | English ↔ Chinese | PASS | |
| MR-20 | Language and typography | Chinese UI | PASS | |
| MR-21 | Voice | English, Chinese UI | PASS | |
| MR-22 | Voice | English | **NOT RUN** | Reason not supplied by the owner. Accepted validation exception for closing Phase 3.0.8 (owner decision), carried forward to Phase 3.3 (Voice Model Management), when safe model deletion and re-download exist. Not a pass |
| MR-06, MR-07 | — | — | BLOCKED | 6.8 |
| MR-30…MR-38 | — | — | DEFERRED | 6.8 |

| Summary | Count |
|---|---:|
| PASS | 19 |
| FAIL | 0 |
| NOT RUN | 1 (MR-22, accepted exception) |
| Executed / current scenarios | 19 / 20 (95%) |
| Pass rate among executed | 19 / 19 (100%) |
| BLOCKED | 2 (MR-06, MR-07) |
| DEFERRED | 9 (MR-30…MR-38) |
| **Total accounted for** | **31** |

The section 6.1 safety rules were the guidance for this session. Whether each cleanup step
(`TEST 3.0.8` dreams deleted, draft slot, language, clock) was completed was not reported
separately.

## 7. Known limitations

- **Native coverage:** CI and the automated tests cover TypeScript, lint and Node.js domain logic
  only. They do not cover native code, UI, AsyncStorage on a device, the Whisper engine or
  end-to-end flows. Those were checked manually in 3.0.8.2, 3.0.8.3 and the Release smoke test,
  which are scenario checks, not exhaustive tests.
- **Owner-reported evidence:** the macOS, Xcode, iPhone and Release results are the owner's
  reports. Partial terminal output was supplied (5.9); complete logs, the iOS version, the exact
  Mac commit and per-language sub-results were not (sections 5.9, 6.9).
- **Open validation items:**
  - MR-22 (fresh-device model download, cancel and retry): NOT RUN, reason not supplied.
    Accepted as a validation exception for closing Phase 3.0.8 and carried forward to Phase 3.3
    (Voice Model Management). This is not a pass.
  - Japanese transcription and the old `dreamoasis://dev/voice-lab` deep link: not yet tested on
    the device.
  - Windows: Metro (`npx expo start --dev-client`), the physical iPhone connection and the
    debugger smoke check are pending. They can be done in the next Windows development session.
  - MR-06/MR-07 BLOCKED; MR-30…38 DEFERRED to their phases.
- **Windows file symbolic links:** the hosted Windows runner ran RT8 natively. The Windows EPERM
  fallback path is covered by RT19–RT21 (simulated); no hosted run has exercised it.
- **Test inventory:** strict mode does not prove that every earlier test still exists. A reviewed
  test-inventory baseline is not automated.
- **Phase 3.1+ work:** the manual checklist depends on behavior that changes later. Samples are
  still seeded on a fresh install (Phase 3.2), and storage-failure handling is Phase 3.1.
- **Phase 3.0.9 security review (pending; not remediated here):**
  - `minimatch` and `css-what` moderate findings;
  - the `eslint@9.39.5` support-status warning;
  - Node.js 22 and pinned action version maintenance.

  *Later status:* this snapshot is kept as written for Phase 3.0.8. These items were reviewed
  afterwards in Phase 3.0.9 (December 15, 2026). See `docs/dependency-security.md`, "Review 2 —
  Phase 3.0.9", for the dispositions and reassessment triggers. None of the findings was fixed.
- **Local tooling:** Expo rewrites the local `tsconfig.json` during native builds (5.10). After a
  build, inspect `git diff -- tsconfig.json` and restore only the known unintended Expo change.
- **Local native projects:** Git and GitHub comparisons cover tracked files only. The owner's
  local `ios/` folder has not been independently verified.
- **Release build:** the smoke test is a local Release configuration on one device. It is not
  TestFlight, App Store or production distribution acceptance.

## 8. Acceptance status (3.0.8.4)

| Requirement | Status |
|---|---|
| 1. Section 5.9 filled from a real Mac run (`npm run check` 486/486 strict, `test:tools` 25/25 with native RT8, development build installed and launched) | Met (owner-reported) |
| 2. Section 6.9 filled from a real device session: runnable scenarios PASS or with a reviewed FAIL disposition; MR-06 and MR-07 stay BLOCKED | Met: 19 PASS, 0 FAIL, BLOCKED kept |
| 2a. Every NOT RUN has a reason | **Accepted exception:** MR-22 is NOT RUN and no reason was supplied. The owner accepted it as a validation exception for closing Phase 3.0.8 and carried it forward to Phase 3.3. This is an acceptance decision, not evidence that MR-22 passed |
| 3. Failures reported and decided separately; no repair inside this phase | Met: no application failure; the environment issues (5.10) were resolved without code changes |
| 4. `docs/dependency-security.md` pending macOS items recorded | Met: `npm ci`, `npx expo run:ios --device` and the app smoke test are recorded there |
| 5. Independent review and owner acceptance of this report | Met: owner approval (Dec 15, 2026) and final independent GitHub review passed |

**Phase 3.0.8 is complete:** approved by the owner with the MR-22 exception, and the final
independent GitHub review passed. The results and evidence limitations above are unchanged. Phase
3.0.9 (Dependency Security Review) follows; see `docs/dependency-security.md` (Review 2).

## 9. Release build smoke test — owner-reported, December 15, 2026

Command run by the owner:
```bash
npx expo run:ios --device --configuration Release
```
- **Build and install:** the Release build installed successfully on the iPhone 17 Pro Max.
- **Automatic launch:** failed with CoreDeviceError 4000 ("required XPC connection to
  remoteService unavailable"). This is the device-launch step of the tooling, not the app.
- **Manual launch:** the owner then opened the installed app on the iPhone; it ran normally.

| # | Smoke check | Result |
|---|---|---|
| 1 | Independent launch without Metro | PASS |
| 2 | Existing dream data and cards preserved | PASS |
| 3 | Creating and saving a test dream | PASS |
| 4 | Persistence after force-quit and relaunch | PASS |
| 5 | English and Simplified Chinese switching | PASS |
| 6 | On-device Whisper recording and transcription | PASS |
| 7 | No developer menu or diagnostic screen | PASS |
| | **Total** | **7/7 PASS** |

- During the Release build, Expo logged again that it updated the `include` property of
  `tsconfig.json` (5.10).
- **Development build restored afterwards:** acknowledged by the owner. The restoration terminal
  output and the final `git status` were not supplied.
- This is a local Release configuration smoke test. It is not TestFlight, App Store or production
  release acceptance.
