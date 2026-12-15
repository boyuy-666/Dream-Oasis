# 🌙 Dream Oasis

An AI-powered dream journal and Dream Card collection app. Record a dream, unveil a collectible card, and build your collection.

**Stack:** React Native · Expo SDK 58 · TypeScript · Expo Router · Expo development build (`expo-dev-client`)

**Status (December 15, 2026):** `main` holds Phase 2 (Dec 7, 2026): the on-device voice-to-text MVP and English / Simplified Chinese localization, accepted on a physical iPhone (323/323 automated tests at the time, Milestone 3.2 functional QA 71/71, Chinese typography QA 7/7 and 8/8, Phase 1 device regression 22/22; earlier: Development Build migration 18/18). The branch `fix/production-cleanup` adds the Phase 3.0 testing infrastructure (486 automated tests, `npm run check`, GitHub Actions CI) and its Phase 3.0.8 validation on macOS and the iPhone (approved by the owner; final independent review pending). Application source and app configuration are unchanged since Phase 2; only a lockfile security update of four transitive tooling packages (Phase 3.0.2a) differs. Roadmap: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Screens
Home · Dream Recording (Quick / Detailed) · Dream Card Reveal · Dream Collection · Card Detail · Edit Dream · Dream Calendar · Profile

## Features
- Record dreams in Quick or Detailed mode, with 1–3 emotions (18 to choose from) and the night they happened
- Unfinished entries auto-save as a local draft and can be continued later
- Every dream grows a collectible Dream Card; rarity (common · rare · epic · legendary) is rolled once
- Edit dreams safely (unsaved-changes protection), delete with confirmation, browse by day in the Dream Calendar
- Night Garden design: Instrument Serif / Sans type and procedural botanical card art
- **Voice to text, on the device:** tap **Speak** in Quick or Detailed Record, talk for up to 60 s,
  review and edit the transcript, then **Add to dream**. Whisper Small Q5_1 (multilingual) runs
  locally through whisper.rn; nothing is uploaded and there is no cloud transcription.
  - The ~190 MB model is downloaded on demand after you confirm, from a pinned revision of the
    official whisper.cpp repository on Hugging Face, and checked against its exact size and
    SHA-256 before it is used. Downloads can be cancelled and retried; if iOS purges it from the
    cache, the app asks to download it again. Writing by hand always works without it.
  - The spoken language is detected automatically (English and Mandarin; never translated).
  - Chinese transcripts are converted offline from Traditional to Simplified characters with
    opencc-js (characters only; your edits are never converted). Licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **English and Simplified Chinese:** the whole app, including accessibility labels, switches
  instantly in Profile › Settings › Language (English by default; the device language is not
  followed). Your own dream text is never translated; generated card text is shown in the chosen
  language. Chinese uses the iOS system font PingFang SC with dedicated sizes, weights and wrapping.

## Development workflow (verified)
| Machine | Role |
|---|---|
| **Windows** | Primary development (with Claude). Edit code, run checks, run Metro. |
| **GitHub** | Source of truth; the only sync between Windows and the Mac. Runs CI (**Dream Oasis CI**: Linux and Windows quality checks, dependency audit). |
| **macOS + Xcode 27.2** | Compiles the iOS development build locally and installs it on the iPhone (validated on an Apple silicon Mac). |
| **iPhone** | Runs the development build, loading JavaScript from Metro (verified with Metro on Windows). |

Requires **Node.js 22.13.0 or later on the Node.js 22 line** on both machines: the locked Expo and React Native packages need it, and the strict test mode needs 22.10.0 or later. CI uses 22.24.0. Signing uses a free Apple **Personal Team**; no EAS cloud builds or paid services.

### Windows — daily development
```bash
npm ci
npx expo start --dev-client
```
`npm ci` installs exactly what `package-lock.json` records; it never rewrites the lockfile.
Open the Dream Oasis development build on the iPhone and pick the server (same Wi-Fi as the PC; otherwise `npm run tunnel`). JavaScript changes reload instantly; no Mac needed.

Expo Go still works for JavaScript-only checks (`npx expo start --go`), but it cannot run voice
to text: whisper.rn and the microphone stream are native modules that exist only in the Dream
Oasis development build. Test voice features only in the development build.

### macOS — build and install on the iPhone
Needed the first time, after 7 days (Personal Team builds expire), and whenever native code changes (a native dependency, an `app.json` plugin/permission/identifier, or the Expo SDK).

```bash
git pull
npm ci
npx expo run:ios --device
```
This generates `ios/` locally (gitignored, never committed), compiles with Xcode and installs on the connected iPhone. Choose your Personal Team when asked for a signing team.

First install on the iPhone:
- Turn on **Developer Mode**: Settings → Privacy & Security → Developer Mode.
- Trust the developer: Settings → General → VPN & Device Management.

If the build fails with "no provisioning profile found" (exit code 65), open the generated
`ios/*.xcworkspace` in Xcode and check that automatic signing uses your Personal Team and that the
bundle identifier is still `com.dreamoasis.app`, then build again.

Expo may rewrite the local `tsconfig.json` during a native build or `expo start` (it reformats
`paths` and drops `.expo/types/**/*.ts` and `expo-env.d.ts` from `include`). Keep the committed
version: after a build, inspect the change with `git diff -- tsconfig.json`, and run
`git restore tsconfig.json` only if the diff is just that Expo rewrite. Keep any configuration
edit you made on purpose.

Personal Team limits: builds expire after 7 days, a free team can only have a few apps installed on a device at once, and paid-only capabilities (such as push notifications) are unavailable. The bundle identifier must be unique across Apple; if Xcode reports `com.dreamoasis.app` as unavailable, ask before changing it.

## Scripts
| Command | Purpose |
|---|---|
| `npm start` | Start Metro (targets the development build now that `expo-dev-client` is installed) |
| `npm run tunnel` | Start with a tunnel (different networks / strict Wi-Fi) |
| `npm run check` | Quality check before any commit: typecheck, lint, `lint:tests`, `lint:tools`, then the full test suite in strict mode |
| `npm test` | All automated tests (486 tests in 23 files at the time of writing) |
| `npm run test:voice` · `test:i18n` · `test:dreams` · `test:storage` · `test:helpers` · `test:tools` | One test category |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint (app) |
| `npm run lint:tests` · `lint:tools` | ESLint for `tests/` and `tools/`, zero warnings allowed |

Details of the test commands, strict mode and CI: [tests/helpers/README.md](tests/helpers/README.md).

## Project structure
See [CLAUDE.md](CLAUDE.md). Roadmap: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md). iPhone test
procedures: [docs/voice-recording-testing.md](docs/voice-recording-testing.md).

## Voice Lab (archived)
The development-only Voice Lab (model management, microphone test, Base/Small model comparison,
WER/CER scoring, benchmarks) was removed before the merge. Its last state is preserved by the
annotated tag `archive/voice-lab` (commit `1266bf7`). To look at it without touching your work:
```bash
git fetch origin --tags
git worktree add ../dream-oasis-voice-lab archive/voice-lab
```
Don't merge it back; reuse ideas in new, reviewed code instead.

## Known limitations
- Not yet retested after the Voice Lab removal: a fresh-device model download, and cancelling /
  retrying a download (MR-22, carried forward to Phase 3.3). Japanese transcription and opening an
  old Voice Lab deep link are also untested.
- There is no in-app way to delete the downloaded speech model yet (planned for Phase 3.3).
- Devices that used the Voice Lab may still have the old Base model (~60 MB) in the iOS cache; the
  app ignores it and iOS may remove it.

## Privacy
Dreams are stored locally on-device (AsyncStorage). No accounts, no paid services. Speech is
transcribed on the iPhone; recordings are temporary files that are deleted after transcription
and are never uploaded, stored with your dreams, or logged. The only network access for voice is
the one-time model download.
