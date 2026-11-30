# 🌙 Dream Oasis

An AI-powered dream journal and Dream Card collection app. Record a dream, unveil a collectible card, and build your collection.

**Stack:** React Native · Expo SDK 58 · TypeScript · Expo Router · Expo development build (`expo-dev-client`)

**Status (November 30, 2026):** Development Build migration complete; 18/18 physical iPhone regression tests passed. Roadmap: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Screens
Home · Dream Recording (Quick / Detailed) · Dream Card Reveal · Dream Collection · Card Detail · Edit Dream · Dream Calendar · Profile

## Features
- Record dreams in Quick or Detailed mode, with 1–3 emotions (18 to choose from) and the night they happened
- Unfinished entries auto-save as a local draft and can be continued later
- Every dream grows a collectible Dream Card; rarity (common · rare · epic · legendary) is rolled once
- Edit dreams safely (unsaved-changes protection), delete with confirmation, browse by day in the Dream Calendar
- Night Garden design: Instrument Serif / Sans type and procedural botanical card art

## Development workflow (verified)
| Machine | Role |
|---|---|
| **Windows** | Primary development (with Claude). Edit code, run checks, run Metro. |
| **GitHub** | Source of truth; the only sync between Windows and the Mac. |
| **macOS + Xcode 27.2** | Compiles the iOS development build locally and installs it on the iPhone. |
| **iPhone** | Runs the development build, loading JavaScript from Metro (verified with Metro on Windows). |

Requires Node 20+ (22 LTS recommended) on both machines. Signing uses a free Apple **Personal Team**; no EAS cloud builds or paid services.

### Windows — daily development
```bash
npm install
npx expo start --dev-client
```
Open the Dream Oasis development build on the iPhone and pick the server (same Wi-Fi as the PC; otherwise `npm run tunnel`). JavaScript changes reload instantly; no Mac needed.

Expo Go still works for JavaScript-only checks: `npx expo start --go`.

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

Personal Team limits: builds expire after 7 days, a free team can only have a few apps installed on a device at once, and paid-only capabilities (such as push notifications) are unavailable. The bundle identifier must be unique across Apple; if Xcode reports `com.dreamoasis.app` as unavailable, ask before changing it.

## Scripts
| Command | Purpose |
|---|---|
| `npm start` | Start Metro (targets the development build now that `expo-dev-client` is installed) |
| `npm run tunnel` | Start with a tunnel (different networks / strict Wi-Fi) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |

## Project structure
See [CLAUDE.md](CLAUDE.md). Roadmap: [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Privacy
Dreams are stored locally on-device (AsyncStorage). No accounts, no paid services.
