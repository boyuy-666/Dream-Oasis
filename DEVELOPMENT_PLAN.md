# Dream Oasis — Development Plan

Last updated: December 1, 2026. On `main`: **Development Build migration complete** (18/18 physical iPhone regression tests passed). In progress on `feature/voice-to-text`: **Voice-to-Text Milestone 1 verified on the iPhone** (11/11 acceptance checks); **Milestone 2** (microphone recording + offline transcription in the Voice Lab) implemented and validated in code, iPhone QA pending.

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
- Voice-to-text capture (on-device Whisper) — **in progress**, see the section below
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

## Voice-to-Text (on-device Whisper) — in progress on `feature/voice-to-text`
Approved approach: `whisper.rn` 0.7.4 (whisper.cpp, Metal GPU), `expo-audio` `AudioStream` behind
a custom capture adapter, `expo-file-system` for model downloads; English and Mandarin; no cloud
transcription, no paid services, no audio uploads.

**Milestone 1 — native foundation, model management, Voice Lab: ✅ verified on the iPhone (Dec 1, 2026)**
- Dependencies: `whisper.rn` 0.7.4 (exact), `expo-audio` 58.0.12, `expo-file-system` 58.0.15,
  `buffer` 6.0.3 (pure JS, required by whisper.rn); Expo 58.0.25 and React Native 0.88.1 unchanged.
- `expo-audio` plugin: microphone permission text; background playback and recording disabled.
- `src/voice/`: engine interface + Whisper engine (local files only, Metal, load / release /
  benchmark / file transcription), structured errors, pinned model catalog, model manager.
- Models: `ggml-base-q5_1.bin` (59,707,625 bytes, default) and `ggml-small-q5_1.bin`
  (190,085,487 bytes, comparison), revision `5359861c…`, SHA-256 verified after download.
- Model manager: free-space check, `.part` download with progress and cancel, size + SHA-256
  verification before install, delete and re-download, restart-based recovery from interrupted
  downloads, availability re-checked before every initialization.
- Storage: `Paths.cache/voice-models` — excluded from iCloud backup, but iOS may remove it; a
  removed model shows a re-download prompt (internet required) and manual recording keeps working.
- Voice Lab (development builds only): engine and Metal status, model status / download / verify /
  delete, load time, whisper.cpp benchmark, offline transcription of the English JFK sample.
- Validation in code: TypeScript, ESLint, voice logic tests (64), iOS release and development
  bundle exports (Voice Lab absent from release). Expo Doctor 18/20 (2 checks need network).

Milestone 1 device results (iPhone 17 Pro Max, development build compiled locally with Xcode 27.2)
- Native iOS compilation succeeded; the Voice Lab works.
- Base and Small: download, size + SHA-256 verification, load and transcription all passed.
- Fully offline transcription (network off) passed.
- Deletion, cancellation, cleanup and app regression passed. Milestone 1 acceptance QA: **11/11**.

| Model | File size (bytes) | JFK sample (11 s) | RTF | Encoder bench, 2 / 4 / 6 / 8 threads |
|---|---|---|---|---|
| Base Q5_1 | 59,707,625 | 183 ms | ≈ 0.017 | 65 / 71 / 65 / 64 ms |
| Small Q5_1 | 190,085,487 | 341 ms | ≈ 0.031 | 208 / 209 / 211 / 210 ms |

These measurements come from the Milestone 1 Voice Lab (one English sample, engine-default
threads for transcription). They do not establish continuous real-time performance or Mandarin
accuracy. The benchmark's capability string is not, on its own, evidence of the acceleration
backend actually used; the Voice Lab reports the context's own GPU flag instead.

Milestone 1 limitations
- Memory use was not measured.
- Cached models can be purged by iOS; there is no backup exclusion for Documents in Expo, so cache
  storage is the chosen trade-off.
- Interrupted downloads restart from zero (no resume across app restarts).
- English sample only; Mandarin is tested with our own recordings in Milestone 2.
- Language preference and recoverable unconfirmed transcripts are planned for later milestones.

Milestone 1 configuration fixes (from Expo Doctor on the Mac, 17/20)
- Splash: the top-level `splash` key is no longer in the SDK 58 app config schema (it was being
  ignored, so builds showed the template's default launch screen). Moved to the `expo-splash-screen`
  plugin with the same image, `#0F1613` background and `contain`, at `imageWidth: 200` (Expo's
  default for this asset). The legacy full-screen behaviour is still available through
  `enableFullScreenImage_legacy`, which Expo marks as deprecated. `assets/splash-icon.png` is still
  Expo's placeholder artwork; a Night Garden splash image is a separate design task.
- `expo-asset` (~58.0.21) is now a direct dependency, as `expo-audio` requires; same single copy
  as before.
- Outstanding, deliberately not applied (to isolate Whisper testing on a fixed baseline):
  `expo` 58.0.25 → 58.1.0, `expo-router` 58.0.31 → 58.0.33, `expo-splash-screen` 58.0.14 → 58.0.15.
  Expo Doctor will keep reporting these until they are taken in a separate, deliberate update.

**Milestone 2 — microphone recording + offline transcription in the Voice Lab: implemented (Dec 1, 2026), iPhone QA pending**
- No native change: uses `expo-audio` 58.0.12 `AudioStream`, already compiled into the Milestone 1
  build. No dependency, lockfile, `app.json` or permission change. JavaScript only → Metro reload,
  no Mac rebuild (unless the 7-day Personal Team build has expired).
- `src/voice/audio/`: capture driver interface, expo-audio driver (16 kHz mono int16, permission
  only when recording starts, audio session restored to the iOS default afterwards), recording
  session state machine (60 s limit, one recording app-wide, stall/interruption watchdog, stops
  in the background, stale callbacks ignored), PCM level/duration helpers, WAV writer/validator,
  temporary recording store.
- Temporary audio: PCM stays in memory while the Voice Lab is open (≤ 1.92 MB); a WAV is written
  to `Paths.cache/voice-recordings` only for a transcription or comparison and deleted when it
  ends (success, stop or failure); leftovers are removed when the Lab opens and closes. Never in
  Documents, AsyncStorage or the photo library; never uploaded.
- `src/voice/eval/`: English WER and Mandarin CER (normalisation documented in `errorRate.ts`),
  Base/Small comparison runner (same audio, language and 2 threads; previous model released
  before the next loads; load and transcription timed separately).
- Voice Lab › Microphone test: language, model, permission status, timer, level meter,
  Start / Stop / Cancel, Transcribe, Compare Base and Small, reference text, Clear / Discard.
- Tests: `npm run test:voice` — 172 checks (64 from Milestone 1 + 108 new), Node's built-in
  runner (Node 22+), no new dependency. Device procedure: `docs/voice-lab-testing.md`.

Milestone 2 status
- **Physical iPhone testing is still pending**: microphone capture, interruptions, audio
  session behaviour and all Base/Small measurements have only been verified in code and unit
  tests, not on the device.
- **The default production model is not chosen.** Base and Small are compared in the Voice Lab;
  the decision follows review of the device results in both languages.

Milestone 2 known behaviour and limitations
- Silence threshold: a recording whose peak stays below **−45 dBFS** is flagged "No speech
  detected" (it can still be transcribed, to observe Whisper inventing text from silence). The
  meter is a diagnostic dB scale (−60…0 dBFS), not calibrated sound level; a noisy room can read
  above the threshold.
- Fixed comparison order: **Base first, then Small**, always with release → load → transcribe →
  release. The first load after an app start can be slower (file cache), which penalises Base;
  repeat each comparison and compare the second run.
- Audio session: `AudioStream.start()` switches iOS to `.record` / `.measurement`. On every end
  of a recording (stop, cancel, interruption, background, failure after start) the stream's tap
  and engine are stopped, native expo-audio deactivates the session ~100 ms later (notifying
  other apps so their audio can resume), and the app sets the category back to the iOS default
  `.soloAmbient` via `setAudioModeAsync` (best effort; a failure there is ignored). A permission
  failure never starts the microphone or changes the session. The microphone lock is held until
  this teardown has finished, so a new recording cannot overlap it. Side effect: expo-audio's
  module-wide mode is left at "no recording, does not mix"; a future expo-audio feature must set
  its own mode.
- Interruptions (calls, Siri, route changes) are not reported for streams by expo-audio 58.0.12;
  they are detected as "no audio for 1.5 s" (3 s before the first buffer).
- Scoring: WER (English) and CER (Mandarin) need a typed reference; one reference per recording.
  Case, punctuation and spacing are ignored; numbers are compared as written (`4:30` ≠ "four
  thirty"); Simplified and Traditional characters are not converted (flagged when they differ);
  Latin letters inside Mandarin count one per character; no inverse text normalisation.
- Temporary WAV files are kept "in use" until the native transcription that reads them has
  settled; only then are they deleted. Cleanup on opening or leaving the Lab skips in-use files.
- Memory use is not measured.

Next milestones: 3 real-time capture and incremental transcription · 4 waveform and recording sheet ·
5 Quick / Detailed Record integration · 6 Draft Auto-Save integration · 7 errors and cleanup ·
8 physical iPhone performance and regression testing.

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
- Default speech model (base vs. small) after the Milestone 2 device comparison is reviewed
- Transcription thread count (2 is the initial test setting, not a proven optimum)
- Which free AI provider / on-device model to use for interpretations
- Whether to add cloud sync
