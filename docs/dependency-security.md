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

## Findings recorded before Review 2 (December 11–15, 2026; superseded by Review 2 below)

`npm audit --audit-level=high --include=dev` (local and CI, December 11–15, 2026): 0 critical, 0
high and 6 moderate findings. It exits 0, because only high and critical findings fail the CI
audit job.
- `minimatch` 10.2.6 via `@expo/fingerprint` → `expo`: the accepted risk above (GHSA-g3hv-75wg-m249,
  GHSA-c859-jr93-m5j4). Counted as three entries: `minimatch`, `@expo/fingerprint`, `expo`.
- **New:** `css-what` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff, moderate)
  via `css-select` → `react-native-svg`. Three entries. npm offers only a breaking `--force`
  change of `react-native-svg`.
  - Not yet assessed and not accepted at that time (assessed and dispositioned in Review 2).
  - Assessing it is Phase 3.0.9 work, together with the ESLint 9.39.5 status (above) and the
    maintenance of the CI Node.js version (22.24.0) and the pinned GitHub Actions SHAs.
- No `npm audit fix`, override or upgrade has been applied since Review 1.

## Review 2 — Phase 3.0.9 (December 15, 2026)

- Branch: `fix/production-cleanup` at `13d09ec` (no executable or dependency change since
  `5dbda31`, Review 1's lockfile update).
- Environment: Linux cloud container, Node.js 22.23.4, npm 10.9.9. Advisory data from the npm
  registry (`npm audit`) and the GitHub Advisory Database pages, read on December 15, 2026.
- Scope: audit and decisions only. **Nothing was fixed, upgraded or overridden.** No
  `npm audit fix`, `--force`, `overrides`, Expo SDK, React Native, ESLint, CI or action-pin change.
- Decisions approved by the product owner (December 15, 2026).

### Audit results

| Command | Exit code | Critical | High | Moderate | Low |
|---|---:|---:|---:|---:|---:|
| `npm audit --json` | 1 | 0 | 0 | 6 | 0 |
| `npm audit --audit-level=high --include=dev` | 0 | 0 | 0 | 6 | 0 |
| `npm audit --omit=dev --json` | 1 | 0 | 0 | 6 | 0 |

817 dependencies (518 prod, 259 dev, 44 optional, 18 peer).

The 6 entries come from **two directly affected packages**, `minimatch` and `css-what`. The other
four entries (`@expo/fingerprint`, `expo`, `css-select`, `react-native-svg`) are **propagated**: npm
lists them only because they depend on an affected package.

npm classifies all six as production dependencies (`--omit=dev` reports the same). That
classification does not show whether code is in the mobile app bundle; see the exposure evidence
below.

A pass at the high threshold (exit 0) means no high or critical finding. It does not mean zero
vulnerabilities.

### A. `minimatch` 10.2.6 — ACCEPT TEMPORARILY (renewal of Review 1's accepted risk)

Chain: `expo@58.0.25 ──(^0.21.10)──► @expo/fingerprint@0.21.10 ──(^10.2.6)──► minimatch@10.2.6`

| Advisory | CVE | Severity | Affected | Fixed in | Prerequisite |
|---|---|---|---|---|---|
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | CVE-2026-118764 | Moderate (CVSS 4.0 6.9) | ≥ 7.0.0 < 11.0.1 | 11.0.1 | An attacker supplies glob patterns; amplification in pattern pre-processing (optimizationLevel ≥ 2) causes CPU and memory exhaustion (denial of service) |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | CVE-2026-140006 | Moderate (CVSS 3.1 5.4) | ≥ 7.4.0 ≤ 11.0.7 | 11.0.8 | The application passes untrusted text through `minimatch.escape()` and uses the result for allow, deny or exclude decisions |

**Dependency constraints:**
- No patched 10.x exists; 10.2.6 is the newest 10.x.
- `@expo/fingerprint` 0.22.0 and 0.23.0 still require `minimatch@^10.2.6`, and Expo 58 accepts
  only `@expo/fingerprint@^0.21.10`.
- npm's only proposal is `npm audit fix --force`, which installs Expo 52: a platform downgrade.

**Exposure evidence (Dec 15, 2026):**
- *Source inspection:* `@expo/fingerprint` (`build/utils/Path.js`) only builds `Minimatch`
  matchers from Expo's default and project ignore patterns. It does not call
  `minimatch.escape()`.
- *Configuration inspection:* Expo CLI calls `@expo/fingerprint` from `expo run` only through its
  build-cache feature (`buildCacheProvider`). `app.json` sets none, and `expo-updates` is not
  installed.
- *Bundle inspection:* an iOS release export (`npx expo export --platform ios`) contained no
  `minimatch` or `@expo/fingerprint` identifiers or strings (`minimatch`, `globparts`,
  `nonrecursive-glob-match`).
- Assessment: development-tooling exposure only, on patterns the repository controls. No mobile
  runtime exposure was found.

**Not approved:** forcing `minimatch` 11 through `overrides` (a major version that
`@expo/fingerprint` does not declare) and downgrading Expo.

**Reassess when:**
- a compatible patched `minimatch` exists (a 10.x backport);
- Expo or `@expo/fingerprint` ships a compatible fix;
- the Expo SDK is upgraded;
- a build cache, `expo-updates` or other fingerprinting features are enabled;
- development tooling starts processing untrusted patterns, projects or pull requests;
- the advisories change.

### B. `css-what` 6.2.2 — DEFER UNTIL COMPATIBLE UPDATE (residual risk temporarily accepted)

Chain: `react-native-svg@15.16.0 ──(^5.1.0)──► css-select@5.2.2 ──(^6.1.0)──► css-what@6.2.2`

| Advisory | CVE | Severity | Affected | Fixed in | Prerequisite |
|---|---|---|---|---|---|
| [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4) | CVE-2026-141401 | Moderate (CVSS 3.1 5.3) | ≥ 3.0.0 < 8.1.0 | 8.1.0 | Untrusted selectors are parsed and re-emitted into a stylesheet (raw `{` `}` survive `stringify()`): CSS injection outside the intended scope |
| [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) | CVE-2026-141400 | Moderate (CVSS 3.1 5.3) | ≥ 2.0.0 < 8.1.0 | 8.1.0 | Untrusted, deeply nested selectors (`:is`/`:not`/`:has`/`:where`) reach `parse()` without catching the stack overflow: denial of service |
| [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff) | CVE-2026-141399 | Moderate (CVSS 3.1 5.3) | ≥ 3.0.0 < 8.1.0 | 8.1.0 | Untrusted, deeply nested selector ASTs are serialized with `stringify()`: denial of service |

**Dependency constraints:**
- The fix exists only in `css-what` 8.1.0 (Dec 2, 2026). There is no patched 6.x.
- `css-select` 5.x requires `css-what@^6.1.0`, 6.0.0 requires `^7.0.0`, and 7.0.0 requires
  `^8.0.0`.
- The newest `react-native-svg` (15.16.2) still requires `css-select@^5.1.0`.
- npm's only proposal is `react-native-svg` 10.0.0: a breaking downgrade.

**Exposure evidence (Dec 15, 2026), by kind:**
- *Source inspection (app):*
  - The app imports only `SvgXml` from `react-native-svg` (`Art.tsx`, `Icon.tsx`, `Waveform.tsx`).
  - Its markup is generated by the app's own code: the botanical art engine, icons, the waveform
    glow, and one localized card-back tagline with `<>&"` removed.
  - The markup has no `<style>` elements or CSS selectors, and no user, remote or AI-generated
    SVG is rendered.
  - The independent repository review confirmed the `SvgXml` usage and the generated artwork.
- *Source inspection (`react-native-svg` 15.16.0):*
  - `css-select` is imported only by `src/css/css.tsx`, the `react-native-svg/css` sub-path.
  - The main entry exports only deprecated stubs named `SvgCss`, `SvgWithCss` and `inlineStyles`,
    which throw "moved to `react-native-svg/css`".
  - `SvgXml` handles `style` attributes with its own simple parser, not `css-select`.
  - No app code imports `react-native-svg/css`.
- *Dependency-tree inspection:* `npm ls` shows one copy of each, as above.
- *Bundle inspection:*
  - The iOS release export contained none of the probed `css-what` and `css-select` error-message
    strings (e.g. "Unmatched selector", "Pseudo-elements are not supported by css-select").
  - Control strings from the app's own code were found.
  - **This is supporting evidence only:** the absence of strings in a minified Hermes bundle does
    not by itself prove that the package code is absent.
- *Runtime testing:* none targeted these packages. The owner's Phase 3.0.8 device and Release
  smoke tests exercised the app's SVG rendering in general, not the CSS path.
- Assessment: no reachable path to the vulnerable code was found under the current architecture.
  This is not a claim that the dependency is harmless.

**Future exposure (not current):**
- Rendering externally supplied SVG could reach the CSS path: user-provided, remotely downloaded,
  future Gallery or AI-generated SVG, especially through `react-native-svg/css` or `<style>`
  content.
- The effect could be a crash (denial of service) or unintended styling.
- The guardrails are in `CLAUDE.md` ("SVG and image security").

**Not approved:** forcing `css-what` 8 or `css-select` 7 through `overrides` (crossing two major
versions under `css-select` 5), downgrading `react-native-svg`, or other overrides.

**Reassess when:**
- a compatible patched chain exists (a `css-what` 6.x fix, or `react-native-svg` moving to a
  patched `css-select`);
- `react-native-svg` changes its CSS-processing dependencies;
- any code imports `react-native-svg/css`;
- the app begins processing externally supplied SVG;
- Gallery or AI features introduce new image-processing paths;
- the Expo SDK is upgraded;
- the advisories change.

### C. ESLint 9.39.5 — DEFER UNTIL COMPATIBLE UPDATE

- **Status:**
  - 9.39.5 (Jul 10, 2026) is the newest 9.x and carries npm's `maintenance` dist-tag.
  - npm marks it deprecated: "This version is no longer supported".
  - The current release is 10.17.0 (Dec 11, 2026).
- **Security:** no ESLint advisory in `npm audit`. The deprecation is a support-status warning,
  not a confirmed vulnerability. ESLint runs only on developer machines and in CI, on this
  repository's code, and is not part of the app.
- **Compatibility constraints:**
  - `eslint-config-expo` 58.0.4 accepts `eslint >= 8.10`.
  - It needs `eslint-plugin-react` 7.37.5 (ESLint peer up to `^9.7`) and `eslint-plugin-import`
    2.32.0 (ESLint peer up to `^9`). Both are their newest releases, so ESLint 10 is not supported
    by the current Expo configuration.
- **Limitation:** the official support page (eslint.org/version-support) could not be reached from
  the review environment. The support status comes from the npm registry.
- **Reassess when:**
  - Expo's ESLint configuration and its required plugins support ESLint 10;
  - an ESLint security advisory is published;
  - the Expo SDK is upgraded.

### D. Node.js (CI 22.24.0) — NO IMMEDIATE CHANGE

- 22.24.0 is the newest Node.js 22 release and a security release: the nodejs.org release post is
  dated Dec 9, 2026, and the release index Dec 7, 2026.
- Node.js 22 is in maintenance LTS until **April 30, 2027**; Node.js 24 until April 30, 2028
  (nodejs/Release schedule, read Dec 15, 2026).
- Local machines run 22.23.4 (Linux review container) and 22.23.5 (owner's Mac); both meet the
  ≥ 22.13.0 requirement.
- **Plan:** migrate to Node.js 24 before April 30, 2027, subject to Expo and React Native
  compatibility. The locked packages' engines already accept `^24.3.0`.
- **Reassess on:** a new Node.js 22 security release (update the CI pin in a separate small
  change) or a toolchain compatibility change.

### E. GitHub Actions pins — NO IMMEDIATE CHANGE

- `actions/checkout` v7.0.1 (`3d3c42e5aac5ba805825da76410c181273ba90b1`) and `actions/setup-node`
  v7.2.0 (`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`) are the latest releases (tags and release
  pages, Dec 15, 2026).
- The GitHub Advisory Database search (Dec 15, 2026) listed no advisory for either action. The
  `actions/checkout` search matched only unrelated packages that mention it.
- **Reassess on:** a relevant advisory or a new security release of either action.

### Evidence limitations

- The GitHub REST advisory API was not reachable from the review environment. Advisory details
  come from the npm audit data and the public GitHub advisory pages.
- eslint.org was not reachable (see C).
- The bundle check probed specific strings; it is supporting evidence, not proof of absence.
- No targeted runtime test was run for either vulnerable code path.

### Still pending (not part of this review)

- **Windows physical-device smoke check** (from Review 1):
  - start Metro on Windows (`npx expo start --dev-client`, or `npm run tunnel`);
  - connect the iPhone development build;
  - reload the app;
  - open the React Native debugger once (press `j` in the Metro terminal).

  Not yet confirmed by the owner. The hosted Windows CI does not substitute for it. It is open
  for the next Windows development session and does not block documentation closure or Phase 3.1
  planning.
