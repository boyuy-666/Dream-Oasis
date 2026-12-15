# Dependency security

Record of dependency security reviews, applied fixes and **accepted risks**. An accepted risk is a
known, unresolved finding that the product owner has decided to tolerate for now — it is not a
fixed vulnerability. `npm audit` findings are never suppressed or globally ignored in this project.

## Review 1 — Phase 3.0.2a (December 8, 2026)

- Branch: `fix/production-cleanup`, on top of `cbaaa9a` (Phase 3.0.2).
- Environment: Linux cloud container, Node.js 22.23.4, npm 10.9.9. Advisory data from the npm
  registry advisory database (the source `npm audit` uses), queried on December 8, 2026.
- Trigger: `npm audit` on Windows reported 6 vulnerabilities (1 low, 4 moderate, 1 critical).

### Result

| | Critical | High | Moderate | Low | Total |
|---|---|---|---|---|---|
| Before (`npm audit`, also `--omit=dev`) | 1 | 0 | 4 | 1 | 6 |
| After (`npm audit`, also `--omit=dev`) | 0 | 0 | 3 | 0 | 3 |

`npm audit` still exits with code 1 because of the three accepted findings below; that exit code
is not a regression-test failure. `--omit=dev` reports the same numbers because the affected
packages are reached through production dependencies of `expo`, even though they are tooling.

### Applied updates (lockfile only)

Four transitive entries in `package-lock.json` were updated (`version`, `resolved`, `integrity`
only; no packages added or removed; `package.json` unchanged; no overrides). Each new version
satisfies every existing parent range, and each integrity hash matches the registry.

| Package | From → to | Required by (range) | Advisories fixed |
|---|---|---|---|
| `cross-spawn` | 7.0.6 → 7.1.2 | `@expo/spawn-async`, `@react-native/debugger-shell`, `eslint` (`^7.0.6`) | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) (critical), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) (high), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) (high) — command/argument injection on Windows |
| `node-forge` | 1.4.3 → 1.4.4 | `@expo/cli`, `@expo/code-signing-certificates` (`^1.4.0`) | [GHSA-w73w-hhm4-q25p](https://github.com/advisories/GHSA-w73w-hhm4-q25p) (low) — RSA multi-prime keys |
| `terser` | 5.51.2 → 5.51.3 | `metro-minify-terser` (`^5.15.0`) | [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) (moderate) — source-map content leak |
| `minimatch` (under `@typescript-eslint/typescript-estree`, dev only) | 11.0.8 → 11.0.10 | `@typescript-eslint/typescript-estree` (`^11.0.1`) | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) (moderate), [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) (low) |

`terser` 5.51.4 also exists; 5.51.3 (the minimal patched release) was chosen deliberately. The
five copies of `minimatch` 3.1.5 (ESLint and its plugins) are outside every advisory range
(they start at 7.0.0).

Unchanged: Expo 58.0.25, React Native 0.88.1, whisper.rn 0.7.4, ESLint 9.39.5, every other
package, all application code and native configuration.

### Accepted risk: `minimatch` 10.2.6 via `@expo/fingerprint`

The three remaining moderate findings are one root cause:

```
expo@58.0.25 ──(^0.21.10)──► @expo/fingerprint@0.21.10 ──(^10.2.6)──► minimatch@10.2.6
```

`npm audit` also lists `@expo/fingerprint` and `expo` themselves, only because they depend on it.

- Advisories: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)
  (moderate: denial of service through “globparts” amplification, affects 7.0.0–<11.0.1) and
  [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) (moderate:
  `minimatch.escape()` output may not match the literal input, affects 7.4.0–11.0.7).
- No compatible fix exists: 10.2.6 is the newest 10.x release and every 10.x is affected;
  `@expo/fingerprint` 0.21.10 is the newest version inside Expo 58’s `^0.21.10`, and even 0.22.0
  still requires `minimatch@^10.2.6`.

**Practical exposure (assessment, December 8, 2026): low.**
- `@expo/fingerprint` is Node.js build tooling (project fingerprints for Expo CLI / updates). It
  runs on the developer’s machine, not in the app.
- It uses minimatch only to build `Minimatch` matchers from ignore patterns (Expo’s defaults plus
  optional project configuration; this project has no `.fingerprintignore` or
  `fingerprint.config.js`). It does not call `minimatch.escape()`, so GHSA-c859 is not reachable
  from it. GHSA-g3hv would need hostile glob patterns supplied by our own repository.
- Release bundle evidence: an iOS release export (`npx expo export --platform ios`) contains no
  minimatch or `@expo/fingerprint` code (no occurrences of `nonrecursive-glob-match`,
  `globparts` or `@expo/fingerprint` in the Hermes bytecode), before and after the update.

**Limits of this assessment.** It is based on reading the installed `@expo/fingerprint` 0.21.10
build output and on this project’s configuration; it did not audit every Expo CLI code path that
may call `@expo/fingerprint`, nor future versions, nor CI environments that might run tooling on
untrusted pull requests.

**Not approved:**
- Forcing `minimatch` 11 onto `@expo/fingerprint` (npm `overrides`): crosses a major version the
  package does not declare support for; untested breakage risk in Expo CLI tooling.
- `npm audit fix --force`: its only proposal is installing Expo SDK 52 — a downgrade of the
  whole platform, which is out of the question.

**Review this risk again** in Phase 3.0.9 (before any production release), and whenever:
`expo` or `@expo/fingerprint` publishes a version that requires a patched `minimatch` (≥ 11.0.10);
the advisories change (new severity, new affected range, a 10.x patch); a new advisory affects
this chain; the project upgrades the Expo SDK; or CI starts running Expo CLI tooling on
untrusted input.

### ESLint 9.39.5 deprecation

`npm ci` warns that `eslint@9.39.5` is no longer supported (npm still tags it `maintenance`; the
current release is ESLint 10.16.0). `eslint-config-expo@58.0.4` itself accepts `eslint >= 8.10`,
but it bundles `eslint-plugin-react@7.37.5` (peer `… || ^9.7`) and `eslint-plugin-import@2.32.0`
(peer `… || ^9`), which do not support ESLint 10. ESLint stays on 9.39.5 until Expo’s ESLint
configuration supports ESLint 10 (re-check with each `eslint-config-expo` release and at the next
SDK upgrade); an ESLint major upgrade needs separate approval.

### Validation

Linux (this review), identical before and after the update: `npm ci` (780 packages, all
integrity hashes verified); `npm test` 323/323 (64 suites), `npm run test:voice` 269/269,
`npm run test:i18n` 54/54, no failed/skipped/todo; `npm run typecheck`, `npm run lint`,
`npx eslint tests --max-warnings 0` and `git diff --check` clean; Expo CLI 58.1.20,
`npx expo config` unchanged (SDK 58.0.0); iOS release and development exports succeed (the
development bundle is byte-identical; release bytecode differs only by build nondeterminism, as
two exports of the same tree also differ). A lockfile-only `npm install` after `npm ci` makes no
changes.

**Pending (not yet validated):**
- Windows — the fixed `cross-spawn` advisories are Windows-specific: `npm ci`, the three test
  commands, `npm run lint`, `npx eslint tests --max-warnings 0`, and `npx expo start --dev-client`
  with the app loaded on the iPhone and the debugger opened once.
- macOS — `npm ci` and `npx expo run:ios --device` (exercises `@expo/spawn-async` /
  `cross-spawn`), followed by an app smoke test.

**Status update (December 15, 2026, Phase 3.0.8):**
- **macOS — done (owner-reported, Phase 3.0.8.2).**
  - Mac: macOS 27.0, Apple silicon, Xcode 27.2, Node.js 22.23.5, npm 10.9.9.
  - `npm ci`, `npm run check` (486 tests) and `npx expo run:ios --device` all passed, followed by
    an app smoke test on the iPhone 17 Pro Max with existing data preserved.
  - A Release build (`--configuration Release`, which runs the release bundling path that uses
    `terser`) passed a 7-item smoke test.
  - Details: `docs/validation/phase-3.0.8-validation.md`.
- **Windows — partly done.**
  - GitHub-hosted `windows-latest` runs `npm ci --no-audit` and `npm run check` (test commands,
    `npm run lint` and `eslint tests --max-warnings 0` among them). It succeeded in runs
    [48894840978](https://github.com/boyuy-666/Dream-Oasis/actions/runs/48894840978) and
    [49643022641](https://github.com/boyuy-666/Dream-Oasis/actions/runs/49643022641).
  - The owner validated `npm run check` on Windows in Phase 3.0.6.
  - `npx expo start --dev-client` on Windows with the app loaded on the iPhone and the debugger
    opened once is **not recorded** and stays pending, for the next Windows development session.

## Current findings for Phase 3.0.9 (not remediated)

`npm audit --audit-level=high --include=dev` (local and CI, December 11–15, 2026): 0 critical, 0
high and 6 moderate findings. It exits 0, because only high and critical findings fail the CI
audit job.
- `minimatch` 10.2.6 via `@expo/fingerprint` → `expo`: the accepted risk above (GHSA-g3hv-75wg-m249,
  GHSA-c859-jr93-m5j4). Counted as three entries: `minimatch`, `@expo/fingerprint`, `expo`.
- **New:** `css-what` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff, moderate)
  via `css-select` → `react-native-svg`. Three entries. npm offers only a breaking `--force`
  change of `react-native-svg`.
  - Not yet assessed and not accepted.
  - Assessing it is Phase 3.0.9 work, together with the ESLint 9.39.5 status (above) and the
    maintenance of the CI Node.js version (22.24.0) and the pinned GitHub Actions SHAs.
- No `npm audit fix`, override or upgrade has been applied since Review 1.
