# Dream Oasis — Development Plan

Last updated: November 30, 2026. Current milestone: **Development Build migration complete** (18/18 physical iPhone regression tests passed).

## Phase 1 — Project initialization ✅
- Expo SDK 58 + TypeScript + Expo Router scaffolded in the existing repo
- Theme tokens, reusable UI kit
- 5 screens with working navigation: Home, Record, Reveal, Collection, Profile
- Local persistence of dreams; offline placeholder card generator
- Validation: `tsc`, `expo lint`, iOS bundle export all pass

## Phase 1.5 — Visual identity: Midnight Blue & Moonlight Silver ✅ (superseded)
- Explored on branch `feature/moonlight-theme`; replaced by the approved Night Garden design below.

## Night Garden native implementation ✅
- Approved direction B rebuilt natively from the HTML prototype (no WebView); reference on `prototype/night-garden-ui`
- Tokens, Instrument fonts, botanical SVG engine (react-native-svg, 10 procedural motifs), custom tab bar
- Home, Quick/Detailed Record, Dream Card system + reveal, Collection + detail sheet
- Existing storage key, dream data, generateCard and rarity logic preserved

## Phase 2 — Core journaling (in progress)
Done on `main`:
- ✅ Random card rarity, rolled once per dream (common 50% · rare 32% · epic 14% · legendary 4%)
- ✅ Edit Dream with Unsaved Changes protection (Save / Keep Editing / Discard), pending People/Tags kept
- ✅ Permanent Delete Dream with confirmation
- ✅ Dream date picker and Dream Calendar (browse dreams by the night they happened)
- ✅ Multi-mood selection: 1–3 ordered emotions (first is primary), 18 emotions, explicit choice required
- ✅ Draft auto-save and recovery for new dreams (one local draft; Keep Draft / Discard / Continue)
- ✅ Durable saving: a dream is reported saved only after storage accepts it; retries never duplicate or re-roll

Remaining:
- Voice-to-text capture (free, on-device where possible) — **next**; native speech recognition was
  researched, nothing implemented on `main` yet
- Search and filter by mood / rarity / date
- Streaks and a morning reminder (local notifications)
- Accessibility pass (Dynamic Type, VoiceOver)

## Development Build migration ✅ (November 30, 2026)
- `expo-dev-client` added; Expo SDK stays at 58.0.25
- Hybrid workflow: Windows + Claude for development → GitHub → macOS + Xcode 27.2 compiles locally
  (`npx expo run:ios --device`) → physical iPhone, signed with a free Apple Personal Team
- Verified: development build on the iPhone connected to Metro on Windows
- **18/18 physical iPhone regression tests passed** (November 30, 2026)
- No EAS cloud builds, no paid services; `ios/` and `android/` are generated locally and never committed

## Phase 3 — Dream Cards & AI
- Replace `generateCard` with a free-tier or on-device model behind the same interface
- Card art (procedural/SVG first), rarity rules, element sets, collection progress
- Share a card as an image

## Phase 4 — Polish
- Onboarding, settings, theme refinements, haptics/sound
- App icon + splash artwork, performance profiling
- Optional backup/sync (free tier) and export

## Phase 5 — Release prep
- TestFlight, privacy policy, App Store assets
- Note: TestFlight and App Store distribution require a paid Apple Developer Program membership;
  development builds currently use the free Personal Team.

## Open decisions
- Voice-to-text engine (native iOS speech recognition vs. an on-device model) and offline guarantees
- Which free AI provider / on-device model to use for interpretations
- Whether to add cloud sync
