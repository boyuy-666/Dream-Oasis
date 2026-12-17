# Dream Oasis — Development Plan

Last updated: December 16, 2026. On `main` (Phase 2, December 7, 2026): **Development Build migration complete** (18/18 physical iPhone regression tests passed) and, since Phase 2, the **on-device Voice-to-Text MVP with English / Simplified Chinese localization** (merged from `feature/voice-to-text`). Acceptance: 323/323 automated tests; Milestone 1 verified on the iPhone (11/11); Milestone 2 English and Mandarin model comparisons succeeded on the iPhone; Milestone 3 first QA 64/70, Milestone 3.1 retest passed; **Milestone 3.2** functional QA 71/71; Chinese chip typography QA 7/7; final Chinese typography QA 8/8; **Phase 1** (Voice Lab archive and removal) device regression 22/22. Since then, on `fix/production-cleanup`: **Phase 3.0 testing infrastructure** (3.0.1–3.0.7 complete; 486 automated tests in 110 suites and 23 files; GitHub Actions CI accepted; 3.0.7a deferred). **3.0.8 final validation** (Dec 15, 2026, owner-reported): macOS `npm run check` 486/486, Xcode development build and iPhone install passed; iPhone manual regression 19 PASS, 0 FAIL, 1 NOT RUN (MR-22, accepted exception carried to Phase 3.3); Release build smoke test 7/7; **complete** (final independent GitHub review passed). **3.0.9 Dependency Security Review** (Dec 15, 2026): 0 critical, 0 high, 6 moderate; no fix applied; `minimatch` accepted temporarily, `css-what` and ESLint 9 deferred until compatible updates, with reassessment triggers (`docs/dependency-security.md`, Review 2). **Phase 3.0 is closed.** **Phase 3.1 — Dream Storage Safety** (item C) is in progress: 3.1.1 audit accepted; 3.1.2–3.1.3 (safe dream-storage loading and Retry, commit `77215cf`) passed independent source-code review and automated validation, subject to a closure follow-up; device acceptance pending. The other production changes (A, B, D) have not started. See below.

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
- ✅ Voice-to-text capture (on-device Whisper): accepted on the iPhone and merged into `main` (Dec 7, 2026); see below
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

## Voice-to-Text (on-device Whisper) ✅ — merged into `main` (Phase 2, Dec 7, 2026)
Approved approach: `whisper.rn` 0.7.4 (whisper.cpp, Metal GPU), `expo-audio` `AudioStream` behind
a custom capture adapter, `expo-file-system` for model downloads; English and Mandarin; no cloud
transcription, no paid services, no audio uploads.

Final product decisions (Dec 1, 2026; supersede the earlier bundled-model and real-time plans)
- **Production model: multilingual Whisper Small Q5_1 only** (190,085,487 bytes), downloaded on
  demand the first time voice recording is used, after explicit confirmation; never bundled.
  Reuses the pinned URL, size + SHA-256 verification and cache management. Base Q5_1 stays for
  development diagnostics (Voice Lab) only. No Medium, Large or Turbo models.
- **Record first, then transcribe automatically** when recording ends. No live transcription and
  no inference while recording. All recognition on the device; English and Mandarin.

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
- Update (Milestone 3): the English and Mandarin model comparisons succeeded on the iPhone and
  the product owner chose **Small Q5_1** as the production model. The remaining Milestone 2
  stability checks are not marked passed until confirmed on the device.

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

**Milestone 3 — end-to-end voice recording MVP: implemented (Dec 1, 2026), iPhone testing pending**
- Entry point: a **Speak** button under the dream text in Quick and Detailed Record opens the
  voice sheet (full screen). Writing by hand always works; nothing about the form changes until
  the user presses **Add to dream**.
- First use (`src/voice/flow/modelSetup.ts`): if Small Q5_1 is ready and verified, recording opens
  directly. Otherwise a setup screen explains on-device, offline recognition and the ~190 MB
  one-time download, with **Download** / **Maybe later**. Real progress (bytes written / total),
  cancel, retry, insufficient-storage and network errors, SHA-256 verification status, eviction
  ("iOS removed the voice model") and re-download. One download at a time app-wide; it continues
  when the sheet is closed ("Continue writing") and shows its progress when reopened. A complete
  file whose record was purged is re-verified instead of re-downloaded.
- Recording: English / 中文 selector (remembered under `dream-oasis:voice-language:v1`), live
  waveform from measured input levels (~25 ms windows), duration, status, **Finish recording**,
  **Cancel**, privacy line. Permission is asked only when recording starts; denied → Open Settings.
  60 s limit for this MVP (production target 10 minutes, after long-recording testing).
- Transcription (`src/voice/flow/voiceFlow.ts`): starts automatically after Finish; loads Small if
  needed (Metal requested, whisper.rn's CPU fallback), 2 threads; calm breathing-glow animation
  with a truthful status (loading / transcribing / paused), no percentage; Cancel keeps the
  recording for Retry. Never starts GPU work in the background: a backgrounded transcription is
  aborted and resumes automatically on return.
- Review: editable transcript; **Add to dream**, **Record again**, **Transcribe again** (e.g. after
  switching language), **Discard**; "No words came through" for empty / non-speech output
  (`[BLANK_AUDIO]`, `(music)`…); a warning for very quiet recordings and for phrases Whisper is
  known to invent ("Thank you for watching", 字幕由…). Raw Whisper output is kept for the session.
- Add to dream appends the reviewed text after the existing text as a new paragraph (existing text
  kept exactly; empty text → the transcript); every other field is untouched; the text is handed
  out once, so repeated taps cannot add it twice; the form change flows into the existing draft
  auto-save. Cancel / Discard / failures leave the form and draft unchanged. No storage schema
  change.
- Resources: one transcription at a time; results of older runs ignored; temporary WAV deleted only
  after the native job settled; closing the sheet aborts, waits, deletes the WAV, then releases
  the model; reopening waits for that teardown; microphone start that never answers fails after
  8 s while the lock is held until native start settles; orphaned WAVs removed on open.
- Tests: 233 (`npm run test:voice`; 172 before + 61 new). Device guide: `docs/voice-recording-testing.md`.
- Chinese script conversion: not added (needs approval). Proposal: `opencc-js` 1.4.2, MIT + Apache-2.0
  (OpenCC dictionaries), no dependencies; only its Traditional→Simplified bundle (`t2cn`, ~109 KB,
  ~53 KB gzipped) would be needed. Without it, Mandarin output may come back in Traditional
  characters and is left for the user to edit.

Milestone 3 known limitations
- Not yet tested on the iPhone (UI layout was checked by type-checking, lint and bundle builds only).
- 60-second recordings; the 10-minute target needs long-recording performance and memory tests.
- The model lives in the app cache: iOS may remove it when storage is low; voice recording then
  asks to download it again (internet needed); writing by hand always works. Downloads run in a
  foreground session and may fail if the app is backgrounded for long; Retry restarts from zero.
- An unconfirmed transcript is lost if the app is terminated (persistence is a later milestone).
- Simplified/Traditional script is not normalised (see above); no punctuation or number clean-up.
- Small is kept in memory while the voice sheet is open and released when it closes; peak memory
  is not yet measured.

**Milestone 3 iPhone QA (Dec 1–2, 2026): 64 of 70 passed, 5 failed, 1 not tested.** Core recording,
model download, transcription, dream integration, draft saving and regression passed. Failed:
Cancel while recording left a blank full-screen modal; cancel transcription → Retry; cancel
transcription → Record again; background during recording; background during transcription.

**Milestone 3.1 — device bug fixes and UI refinement: implemented (Dec 2, 2026), iPhone retest pending**
Root causes and fixes (the four lifecycle failures were not reproduced on a device here; causes
below are confirmed in code or strongly suspected from whisper.rn's native source):
- Blank modal after Cancel (confirmed in code): the flow closed but nothing dismissed the sheet.
  Fixed with one dismissal contract (`flow/sheetBinding.ts`): every exit ends in the flow's
  `closed` state immediately; the binding delivers a confirmed text once, then dismisses once;
  the sheet unmounts and native cleanup continues in the background.
- Late native aborts (suspected cause of the Retry and background failures): whisper.rn 0.7.4's
  `whisperAbortTranscribe` aborts whichever job is active when it runs on its thread pool, so an
  abort requested for an old job (cancel, background) could kill the next job. All engine work
  now runs on one queue (`engine/serialEngine.ts`): a job's slot is held until it and its aborts
  have settled, late stops are ignored, and inference re-checks app state just before starting.
- Teardown timeout: reopening no longer proceeds after 15 s regardless; a bounded wait ends in a
  recoverable busy screen (Retry / Close) and nothing new starts until cleanup has settled.
- Cancel transcription → Record again: recording now waits (bounded) for the native job and the
  WAV cleanup; the previous recording is kept for Retry until a new one replaces it.
- Background during microphone startup: the cancelled start is handled explicitly
  ("Recording didn't start" with Start recording / Back to writing), never stuck on "Starting";
  the microphone never starts by itself on return.
- Background errors during loading or inference are treated as a pause (model reset, automatic
  resume on return) instead of an error screen; "inactive" never pauses.
- Voice Lab (development): a download started there is now mirrored by the voice sheet
  (`ModelManager.watch`).

Language
- App language under Profile (English, 简体中文), stored under `dream-oasis:app-locale:v1`; first
  launch follows the device language. Implemented in `src/i18n/` with existing dependencies only.
- The voice feature (sheet, Speak button, errors, accessibility labels) is fully localized; the
  English / 中文 selector is removed. Speech recognition language is kept separate
  (`dream-oasis:voice-language:v1`) and follows the app language by default.
- Full-app localization is still pending: other screens remain English.
- Chinese output may still be Traditional; script conversion remains pending (no dependency added).

UI refinement
- Shorter first-use copy ("Enable voice recording", approx. 190 MB, free space in GB), MM:SS timer,
  balanced recording layout, refined waveform (32 bars from measured levels, noise floor → flat
  baseline, gentle curve, neighbour smoothing, native-driver scroll, Reduce Motion respected,
  fewer re-renders).

Tests: 279 (`npm run test:voice`): 233 existing (VF15 and VF17 updated for the new dismissal and
record-again requirements) + 46 new (serial engine incl. the whisper.rn abort hazard, lifecycle
regressions with controllable native gates, language, strings, formatting, waveform, download sync).

iPhone retest of Milestone 3.1: passed (reported by the product owner, Dec 2, 2026).

**Milestone 3.2 — global localization, CJK typography, automatic speech detection: implemented
(Dec 2, 2026), iPhone and visual testing pending**
Language (supersedes the Milestone 3.1 language decisions)
- English is the default on every install; the device language is never read and there is no
  System Default option. Profile › Settings › Language opens a sheet (English, 简体中文). The choice
  applies immediately (no restart; navigation, forms, drafts and data untouched) and is stored
  under the existing key `dream-oasis:app-locale:v1` with latest-wins ordered writes, so rapid
  switching can never leave an older choice stored.
- Every production screen and shared component is localized, including accessibility labels and
  hints (the development-only Voice Lab stays English). Typed catalogues `src/i18n/messages/en.ts`
  (source) and `zh-Hans.ts` (`Messages` type: missing or extra keys fail `typecheck`), accessed
  with `useI18n()` → `{ locale, t, v }`; interpolation and counts are functions.
- Domain values are translated at display time only (`src/i18n/domain.ts`): rarity, 18 moods,
  elements, symbols and built-in tags. Generated card titles ("The Water Reverie" → 水之遐想,
  "Unnamed Dream" → 无名之梦) and the Reflection are translated only when the stored text exactly
  matches generateCard's template; anything else (custom titles, user words, edited or older
  Reflections, custom tags, people, places, dream text) is shown exactly as stored. Nothing is
  rewritten, regenerated or re-rolled; storage and draft schemas are unchanged.
- Dates: centralized locale-aware formatting in `utils/dreamDates.ts` (date keys, never via UTC)
  and `utils/dates.ts` (timestamps in local time): "Dreamed on December 1, 2026" / "梦见于 2026年12月1日",
  "Recorded December 2, 2026 · 3:41 PM" / "记录于 2026年12月2日 · 15:41". English output is unchanged.
CJK typography (`src/theme/cjk.ts`)
- Chosen from the text itself (Han, kana, Hangul, CJK punctuation), not from the UI locale, so
  Chinese dreams in the English UI are also set correctly. iOS system font PingFang SC (no new
  font); never italic; weights 400–600; letter spacing 0; no uppercase transform; display sizes
  × 0.94 (detail title 28 pt, card titles ≈ 22.5–24 pt); line height 1.3× titles, 1.6× paragraphs,
  1.4× UI labels. Applied automatically by `AppText` and `TextField`.
- Dream Card (`components/card/cardLayout.ts`): titles wrap to at most 2 lines on the card
  (truncated there only; the detail view shows the full title); with a 2-line title the Reflection
  preview drops to 1 line and the body gaps tighten so the Element / Emotion row and date stay in
  the frame. Proportions and artwork unchanged. The card back tagline is localized.
Speech recognition
- Whisper now auto-detects the spoken language: `language: 'auto'`, `translate: false`,
  `maxThreads: 2` (verified against whisper.rn 0.7.4: an empty language would silently mean "en").
  The production flow no longer reads the stored speech-language preference
  (`voice/preferences.ts` is legacy, Voice Lab keeps its manual selector). The detected language
  is kept on the review state for diagnostics only (never logged). A language-specific retry was
  evaluated and not implemented (needs product approval).
Lifecycle fixes
- A: the app state is re-checked immediately before the native microphone start (after any
  waits); backgrounded → "Recording didn't start", no capture, no automatic restart on return.
- B: locale persistence race (latest-wins writes, a superseded write is skipped).
- C: Retry after a cancelled transcription waits for the previous native job only for a bounded
  time, then shows a recoverable busy state (Try again / Close); never overlaps inference and
  never releases the previous job's WAV or slot on a timeout.
Final review (approved by the product owner, Dec 2, 2026)
- Simplified Chinese transcripts: `opencc-js` 1.4.2 installed (pinned exactly; the only
  package-lock change is its own entry; no install scripts, no dependencies; registry-signed with
  SLSA provenance; integrity hash verified). Only the `opencc-js/t2cn` entry is imported (Metro
  bundles `dist/esm/t2cn.js`). A transcript Whisper detected as Chinese (`zh`/`yue`) with no kana
  or Hangul is converted Traditional → Simplified (`tw` → `cn`: characters only, never vocabulary)
  once, before the editable review; Whisper's raw output is kept for the session; English,
  Japanese, Korean and other languages are untouched; user edits, dreams and drafts are never
  converted; independent of the UI language; a failure keeps the original. Release bundle:
  3,293,969 → 3,402,341 bytes of Hermes bytecode (+108 KB, +57 KB gzipped). MIT and Apache-2.0
  notices in `THIRD_PARTY_NOTICES.md`.
- Production recognition is fixed (`PRODUCTION_RECOGNITION`: 'auto', 2 threads; WhisperEngine
  always `translate: false`); `VoiceFlow` no longer accepts a language or thread override.
- Typography: CJK styling only when CJK is the text's main script (≥ 1 CJK character per 4 Latin
  letters), so English text with a Chinese word keeps the Latin typography; Japanese text (kana)
  uses Hiragino Sans and Korean Apple SD Gothic Neo, never PingFang SC.
- Card: the title's measured line count (onTextLayout) decides the Reflection lines; the
  Reflection is the only body row that may shrink, so metadata and the date stay in the frame.
- Visible validation/save messages are stored as message references and follow a language change.
- Profile: an opaque status-bar backdrop keeps scrolled content out from under the clock / Dynamic
  Island (likely cause of the reported overlap; device verification pending).

Tests: 337 at the Milestone 3.2 commit (343 after Milestone 3.2.1) (`npm run test:voice`): 279 from Milestone 3.1 (G2, LO2–LO7, VF5, VF18, VF19 updated
to the approved Milestone 3.2 language requirements) + 58 new (lifecycle A/C, locale race, Whisper
config, message key completeness, domain values, content and Reflection preservation, dates in
both locales and time zones, CJK typography and script fonts, card title layout, English default,
script conversion, fixed recognition settings, localized messages and sample).

Milestone 3.2 iPhone checklist: 71/71 passed (reported by the product owner, Dec 2, 2026).

**Milestone 3.2.1 — final CJK visual polish: implemented (Dec 2, 2026), visual retest pending**
- Semantic CJK sizes (`cjkFontSize`) replace the uniform 0.94 display scale: hero 37.5 → 30,
  screen/detail titles 28 → 26, section headings 20.5 → 21, feature headings 24.5 → 22, dream
  titles 19–20 → 20–20.5, detail-card titles 23–24 → 21.5–22, grid-card titles 16.5–18.5 → 17–18
  (width-responsive), quotes 18–19 → 17–17.5, body and buttons 16 → 15; text ≤ 14 pt unchanged.
  Large titles use a 1.25× line height; the italic greeting accent no longer gets the 1.6×
  paragraph line height. English typography unchanged.
- Garden: greeting ≈ 20% smaller with tighter lines; CTA heading 21 pt on one line in its column.
- Collection: title on one line at 22 pt (the forced line break is removed from the Chinese
  string), count unchanged; Chinese filter chips use 13.5 pt labels and tighter padding/gaps
  (still horizontally scrollable with an end inset).
- Record writing canvas 18 pt for Chinese; button labels use the UI line height.
- Chinese weights (PingFang SC, no font assets): Regular for large headings (greeting, page
  titles, dream card titles), body and Reflection; Medium for section headings, the Garden feature
  heading and buttons; Semibold only for deliberate emphasis. Japanese/Korean weights unchanged.

Device-driven corrections (after the owner's iPhone screenshots; the 30 pt Regular greeting is kept)
- Garden CTA: on the iPhone the 21 pt heading still wrapped as 昨夜给你留下了什 / 么？ (the width
  estimate did not match the device). Chinese now uses 19.5 pt Medium in a column widened up to
  the artwork (window − 128 pt: 262 pt on a 390 pt-wide iPhone; English keeps 220 pt). Short catalogue
  texts carry a natural break hint (`BREAK_HINT`); `BalancedText` breaks there only if the device
  wraps the text (昨夜给你 / 留下了什么？; the intro and CTA body break between sentences).
- TextField placeholder bug: `input.value ?? input.placeholder` never used the placeholder for an
  empty controlled input (`''` is not nullish), so Chinese placeholders got the Latin serif. Now
  `inputTypographyText` (placeholder while empty/whitespace, else content); Chinese dream inputs
  use one consistent 17 pt for placeholder and text (separate placeholder styling would switch
  styles on the first keystroke); single-line inputs 15 pt.
- Record (Chinese): heading 24 pt, Quick/Detailed labels 14 pt Medium, Speak / sample actions
  12.5 pt; the end of the scroll view now clears the 28 pt save-bar fade by 24 pt (was 4 pt), so
  More and the expanded moods scroll fully into view (also in Edit; both languages).
- Date picker (Chinese): title 22, month 18, selected-date subtitle 13, weekday labels 12, rows
  46 pt (was 50; ≥ 44 pt touch targets); the panel scrolls if it cannot fit (small screens,
  large text). English picker and the Dream Calendar unchanged.
- Tests: 351 (345 + 6: input typography source, break hints, CTA geometry, Record, date picker).
- Device retest follow-up: Chinese emotion chips and More / Show fewer at 12.5 pt, matching the
  Symbols/Tags chips (Quick, Detailed, Edit; Collection filters unchanged). Tests: 352.
- Visual QA 7/7 passed. Final Chinese sizes (owner-approved; targeted `cjkSize` overrides, no
  change to the global curves or tokens; supersede the values above):
  Garden — latest dream title 20.5 → 18, CTA heading 19.5 → 18 (Medium, balanced wrapping kept),
  “或者写一篇详细记录” 14 → 15 (parent and link), recent dream rows 20 → 18 (Garden only; Calendar
  rows unchanged via DreamRow `titleCjkSize`), Reflection quote 17.5 → 15; Record — Speak and
  “使用示例梦境” 12.5 → 13 (Quick and Detailed); Collection — rarity filter labels 13.5 → 13
  (counts unchanged). Greeting 30 pt; Emotion / Symbols / More 12.5 pt. Tests: 354.

Accepted baseline: `1266bf7` (71/71 functional, 7/7 chip, 8/8 typography QA).

**Phase 1 — Voice Lab archive and cleanup (pre-merge): accepted (Dec 7, 2026) — commit `ab147d4`, physical-device regression 22/22**
- Archive: annotated tag `archive/voice-lab` (tag object `599c691`) → commit
  `1266bf764e0434fb1e889b54d58fc5d4d55a5f50`, the last commit with the Voice Lab. Pushed from
  Windows and verified through the GitHub API (the cloud session cannot push tags). Recover it
  read-only with `git fetch origin --tags` and `git worktree add ../dream-oasis-voice-lab archive/voice-lab`.
- Removed from development and production builds: the Voice Lab route and screens (model
  management, microphone test, Base/Small comparison), the Profile entry and its strings, the
  Base Q5_1 model (catalog entry, `DEFAULT_MODEL_ID`), the comparison runner (`eval/comparison`),
  WER/CER scoring (`eval/errorRate`), engine benchmarking (`bench`, `BenchmarkResult`,
  `benchmark-failed`), Lab-only errors and labels (`sample-unavailable`, `MIC_PERMISSION_LABELS`),
  `realTimeFactor`, the JFK sample audio and its README, and `docs/voice-lab-testing.md`.
- Kept: Small Q5_1 with its verified size/SHA-256, download/verify/cancel/retry/eviction, automatic
  language detection, OpenCC, recording, waveform, timer, transcription, the serial engine,
  permissions, background handling, review, all storage keys and data, all typography. Generic
  mechanisms the Lab exercised (ModelSetup mirroring a download started outside it, cleanup that
  never deletes an in-use recording) stay, with neutral comments.
- Tests: 354 → 323. Deleted 31 (17 WER/CER, 12 comparison runner T1–T12, K2 Base size/hash, P4
  real-time factor); moved 5 (WhisperEngine adapter G1–G5 → `whisper-engine.test.js`, Small
  fixture); migrated the model-manager / setup / serial-engine fixtures from Base to Small;
  rewrote K5, X6, R1, MS1, MS4, SE7 and V8 for a one-model catalog (leftover Base files and
  records from before the update never vouch for Small and are never deleted).
- No native or dependency change: JavaScript only, Metro reload.

**Phase 2 — merge into `main` (Dec 7, 2026)**
- Verified before merging: feature branch at the accepted `ab147d4`, `main` at `15e5733` (the merge
  base; no divergence), clean tree, no conflicts, archive tag intact, 323/323 tests, TypeScript and
  ESLint clean. Only documentation changed before the merge (README, CLAUDE.md, this plan, QA doc).
- Merged with a standard merge commit through a GitHub pull request (no squash, no rebase); the
  feature branch and the archive tag are kept.

Known limitations at the merge (not marked as passed):
- Not retested after the Voice Lab removal: a model download on a fresh device, and download
  cancellation / retry.
- Japanese transcription (kana and kanji kept, no simplification) and opening an old Voice Lab deep
  link (`dreamoasis://dev/voice-lab`) are still untested on the device.
- The app has no manual model deletion yet (the Voice Lab was the only way); repeatable
  download/deletion testing needs Phase 3 A.
- Devices that used the Voice Lab may keep the old Base model (~60 MB) in the iOS cache; the app
  ignores and never trusts it, and iOS may purge it.
- Legacy voice-language preference code remains (unused); see Phase 3 D.

**Phase 3 — production cleanup (branch `fix/production-cleanup`)**
Separate from the roadmap's “Phase 3 — Dream Cards & AI” below. Status (Dec 15, 2026): the Phase 3.0
testing infrastructure below is on this branch and **closed** (3.0.1–3.0.9 complete; 3.0.7a deferred).
**Phase 3.1 — Dream Storage Safety** (item C) is in progress: 3.1.1 audit accepted; 3.1.2–3.1.3 passed
independent source-code review and automated validation, subject to a closure follow-up; not yet device-accepted (see the
Phase 3.1 block below). The other production changes (A, B, D) are planned only and not started.
Phase 3.1 is the current production phase (item C below; detailed acceptance criteria in
`docs/historical-regression/final-regression-report.md`, section 11). It starts only with owner
approval.
- A. Voice model management under Profile › Settings: download status and storage used; manual
  download of Small Q5_1; cancel and retry; delete with confirmation; no deletion during recording,
  transcription, verification or other model work; release the loaded engine before deleting;
  reuse ModelManager / ModelSetup; English and Simplified Chinese; accepted typography; keeps all
  dreams, cards, drafts and settings; enables repeatable device download/deletion tests.
- B. Sample dreams: stop seeding three sample dreams for new users (start with an empty Garden);
  never delete previously saved samples; keep the manual “Use a sample dream” for now.
- C. Dream storage safety: tell a missing key from a failed read; never write over existing data
  after a failed read; safe retry and error handling; same keys, backward compatible.
- D. Legacy cleanup: remove the obsolete voice-language preference logic (keep shared storage
  interfaces); audit unused engine fields and other obsolete code; keep production regression tests.

**Phase 3.0 — Testing Infrastructure roadmap (owner-approved revision, Dec 2026)**

| Phase | Description | Status (Dec 15, 2026) |
|---|---|---|
| 3.0.1 | Baseline Audit | Complete |
| 3.0.2 | Test Directory Organization | Complete (`cbaaa9a`) |
| 3.0.2a | Dependency Security Hotfix | Complete (`5dbda31`, lockfile only) |
| 3.0.3 | Shared Testing Utilities | Complete (`b6f3efc`) |
| 3.0.4 | Historical Regression Recovery | Complete (`92fe49b` … `b08f2af`) |
| 3.0.5 | Unified Test Commands | Complete (`3bf3671`, `7b4e3aa`) |
| 3.0.6 | Unified Quality Check | Complete (`3cb011c`) |
| 3.0.7 | GitHub Actions CI | Complete (`89ab943`; hosted run accepted) |
| 3.0.7a | Unified Test Control Center | **Deferred** (owner decision; optional future item) |
| 3.0.8 | Final Infrastructure Validation | Complete (owner-approved, final independent review passed; MR-22 accepted exception) |
| 3.0.9 | Dependency Security Review | Complete (commit `fd47080`; dispositions approved by the owner; independent review passed) |

Phase 3.0.5 delivered the six unified test commands on a shared runner, `tools/run-tests.cjs`,
which refuses missing or empty test selections.

**Follow-up candidates for the Phase 3.0.6 design (from 3.0.5):**
- Permanent regression tests for the shared runner.
- Reliable test-result and inventory validation. The runner guarantees that files were
  selected, not that every expected test still exists.
- Explicit handling of skipped, cancelled and todo tests in the quality check.
- Direct ESLint coverage of `tools/`: `expo lint` does not lint the `.cjs` runner, and TypeScript
  does not check it.

**Phase 3.0.6 — Unified Quality Check (complete: commit `3cb011c`; owner Windows validation passed; macOS validated in 3.0.8.2):**
- `npm run check` runs typecheck, lint, `lint:tests`, `lint:tools`, then the full suite in strict
  mode. It stops at the first failure.
- Strict mode (`node tools/run-tests.cjs --strict`) validates Node's structured events, collected
  by `tools/strict-reporter.cjs` into a per-run temporary file. It refuses failed, cancelled,
  skipped and todo tests, skipped and todo suites, any selected file without exactly one
  successful summary of its own, summaries for unselected files, and inconsistent counts. Missing
  or invalid result data is a failure, and a non-zero test process status always wins.
- Requires Node.js 22.10.0 or later (first release with `test:summary`; verified on 22.10.0 and
  22.23.4; 22.0.0 and 22.6.0 fail safe).
- New `tools` test category: `tests/tools/run-tests.test.js` holds 25 runner and strict-mode
  regression tests in scratch repositories. Linked test files are verified with a real file
  symbolic link on Linux and macOS; on Windows without the symbolic-link privilege, a
  documented fallback runs instead (never a skip).
- Still open: a reviewed test-inventory baseline for detecting removed tests (not automatic).

**Phase 3.0.7 — GitHub Actions CI (complete: commit `89ab943`; hosted CI accepted):**
- Accepted run: [Dream Oasis CI run 48894840978](https://github.com/boyuy-666/Dream-Oasis/actions/runs/48894840978)
  on `89ab943` (push to `fix/production-cleanup`, Dec 11, 2026): Quality check (Linux) 486/486,
  Quality check (Windows) 486/486 (RT6/RT7 real junctions, RT8 native), Dependency security audit
  0 high, 0 critical, 6 moderate. Independently reviewed and accepted by the owner.
- Workflow `.github/workflows/ci.yml`, named **Dream Oasis CI**. Development checks only: no
  secrets, signing, native iOS/Android builds, releases or deployments.
- Triggers: a push to any branch (tag pushes do not run), pull requests into `main` (opened,
  synchronize, reopened; `pull_request` only, never `pull_request_target`) and manual
  `workflow_dispatch`. GitHub shows the **Run workflow** button only once the workflow file is on
  the default branch (`main`); until then, runs start from pushes. A branch with an open pull
  request runs twice on purpose: the push run checks the branch head, the pull request run checks
  the merge result.
- Jobs:
  - **Quality check (Linux)** and **Quality check (Windows)**: `ubuntu-latest` and
    `windows-latest`, `fail-fast: false` so both results are always collected. Each checks out the
    event revision, sets up Node.js, prints the commit, OS, Node.js and npm versions, runs
    `npm ci --no-audit` (the committed lockfile, install scripts kept; a lockfile that does not
    match `package.json` fails), then `npm run check`. The workflow does not repeat the check's
    steps or parse test output: the strict quality gate decides. 30-minute timeout.
  - **Dependency security audit** (Linux, independent of the quality jobs: their failure does not
    stop it): `npm audit --audit-level=high --include=dev` on the committed lockfile, without an
    install. Fails on high or critical vulnerabilities and when the audit service or the lockfile
    cannot be read; moderate and low findings are listed without failing. No allowlist, no
    `npm audit fix`. 10-minute timeout. A passing audit job means no high or critical finding,
    not zero vulnerabilities.
- Recorded for Phase 3.0.9 (Dependency Security Review), not fixed here: the local audit of
  2026-12-11 reports 6 moderate, 0 high, 0 critical vulnerabilities: `minimatch` (moderate,
  GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4; via `@expo/fingerprint` → `expo`, as documented
  before) and, newly reported, `css-what` (moderate, GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
  GHSA-9j36-46c5-8qff; via `css-select` → `react-native-svg`). npm offers only breaking `--force`
  fixes for both. `npm ci` also warns that `eslint@9.39.5` is no longer supported.
- Node.js **22.24.0** in all jobs: the Node.js 22 LTS security release of 2026-12-09, which
  supersedes the locally validated 22.23.4 (22.23.5 and 22.24.0 are security releases). Strict
  mode needs 22.10.0 or later; the locked Expo and React Native packages need 22.13.0 or later.
  Bundled npm 10.9.9. Revisit when a new Node.js 22 security release appears.
- Actions pinned to full commit SHAs: `actions/checkout` v7.0.1
  (`3d3c42e5aac5ba805825da76410c181273ba90b1`) and `actions/setup-node` v7.2.0
  (`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`).
- Permissions: `contents: read` only; checkout does not keep credentials. Concurrency: one run per
  workflow, event and ref; a newer push cancels the older run of the same branch or pull request
  (shown as cancelled, never as passed). On `main` a running run is not cancelled by this
  policy, but GitHub keeps at most one pending run per group, so a newer run can replace an older
  pending one.
- Caching: only npm's download cache, through `actions/setup-node` (`cache: npm`, keyed on
  `package-lock.json`). `node_modules`, test results and temporary files are never cached, and
  `npm ci` always runs.
- Finding runs: the repository's **Actions** tab › **Dream Oasis CI**, filtered by branch; each run
  shows its commit SHA. To investigate a failure, open the failed job and the first failed step:
  `npm ci` (lockfile or registry), `npm run check` (npm's `Lifecycle script … failed` line names
  the failing check; strict-mode problems appear as `[run-tests] strict check failed: …`), or
  `npm audit` (the vulnerable package and advisory). Reproduce locally with the same command.
- CI is not device validation: it runs the TypeScript, lint and Node.js test checks only. iOS
  builds (`npx expo run:ios --device` on the Mac), the development build on the iPhone, the
  Whisper model download and on-device transcription are still verified manually.
- Next: 3.0.8 (Final Infrastructure Validation). 3.0.7a was deferred by owner decision.

**Phase 3.0.7a — Unified Test Control Center (deferred by owner decision, Dec 2026; optional future item).**

Deferred: the CLI commands, the strict quality gate (`npm run check`) and GitHub Actions CI are
sufficient for the current development stage. 3.0.7a is no longer a prerequisite for 3.0.8 or any
later phase; if it is revived, it is scheduled separately. Nothing below is implemented (no
dashboard, local server or `test:center` command). The approved requirements are kept unchanged:

Approach: a local web dashboard for Windows and macOS. Originally planned between 3.0.7 and 3.0.8;
since the deferral it is unscheduled and does not precede 3.0.8 or any other phase. The detailed
design and implementation are reviewed separately if it is revived; nothing is built before then.

Functional capabilities:
- Run the complete suite, selected test categories or individual tests; retry failed tests.
- Run the unified quality check.
- Show live logs, plus test counts, suite counts, durations and results.
- Search by test name or historical HR identifier.
- Repeat selected tests for stability verification.
- Stop running test processes safely.
- Show the Git branch, commit and working-tree status.
- Keep a local execution history and export reports.

Individual-test runs, failed-test retries and HR searches must be designed around what the
existing Node.js test runner actually supports. No unsupported runner behaviour is promised.

Proposed architecture, subject to review: `tools/test-center/` (`server.js`, `runner.js`,
`registry.js`, `public/`, `README.md`), launched with `npm run test:center`.

Technical requirements:
- Reuse the unified npm test commands, the Node.js test runner and `npm run check`.
- Independent CLI and GitHub Actions execution stays possible.
- Prefer built-in Node.js modules and plain HTML/CSS/JavaScript; no additional dependencies
  unless justified and approved.
- Windows and macOS support.
- Independent of the production application, and verified to be excluded from the app bundle.

Security requirements:
- Bind to loopback interfaces only: never exposed to the local network or the internet.
- Run only registered, validated commands. Never accept arbitrary shell commands from the
  browser.
- Validate request parameters and test selections, avoid command injection, and protect the
  execution endpoints against unauthorized cross-origin requests.
- Cancel and clean up child processes safely on both platforms, and prevent unintended
  concurrent runs.
- Never expose environment secrets or real user dream data in logs or reports.
- Keep execution history, logs and reports out of Git. No automatic uploads, commits or pushes.
- No cloud deployment or external services.

**Phase 3.0.8 — Final Infrastructure Validation (complete: owner-approved; final independent GitHub review passed).** Record:
`docs/validation/phase-3.0.8-validation.md` (baseline, audit, test inventory, CI evidence, macOS
and iOS build steps and results, device results, Release smoke test, issues and limitations).
- 3.0.8.1 — Final infrastructure audit and validation preparation: **complete** (prepared
  Dec 15, 2026; documentation accepted by the owner).
  - Audit `main` (`4b7bf27`) → `89ab943`: no application source or tracked native and app
    configuration change in Phase 3.0. The locally generated `ios/` and `android/` folders are
    untracked, and the owner's local folders are not verified by this comparison.
  - The only dependency change is the 3.0.2a lockfile security repair (four transitive tooling
    packages).
  - All 323 Phase 2 tests are present; the historical mappings are unchanged since 3.0.4.8.
  - Archive SHA256SUMS 31/31.
  - Linux: `npm run check` 486/486, 110 suites, 23 files, strict check passed. CI run
    [49643022641](https://github.com/boyuy-666/Dream-Oasis/actions/runs/49643022641) on `0aaf663`:
    success.
- 3.0.8.2 — macOS automated validation and native iOS development build: **complete
  (owner-reported, Dec 15, 2026).**
  - Mac: macOS 27.0 (26A8425), Apple silicon (`arm64`), Xcode 27.2 (27B52), Node.js 22.23.5,
    npm 10.9.9, CocoaPods 1.17.0.
  - `npm ci`, `npm run check` (486 tests, 110 suites, 23 files), `npm run test:tools` and native
    RT8: PASS.
  - Xcode development build, installation and launch on the iPhone 17 Pro Max: PASS. Existing
    dreams and settings preserved.
  - Resolved environment issues, not app defects:
    - a first build failed with "no provisioning profile found" (exit code 65); it passed after
      automatic signing, the Personal Team and the unchanged bundle identifier
      `com.dreamoasis.app` were checked in Xcode (exact cause not determined);
    - the device needed developer trust once.
  - Known local tooling behavior: Expo rewrites the local `tsconfig.json` during native builds
    (reformats `paths`, removes `.expo/types/**/*.ts` and `expo-env.d.ts` from `include`). The
    owner inspected and restored the tracked file. The committed `tsconfig.json` is kept; no
    workaround in this phase. After a build, inspect `git diff -- tsconfig.json` and restore only
    the known unintended Expo change.
- 3.0.8.3 — iPhone manual regression of the 20 current scenarios: **complete with one accepted
  exception (owner-reported, Dec 15, 2026).**
  - 19 PASS, 0 FAIL, 1 NOT RUN: 95% of the scenarios executed, all of them passed.
  - **MR-22** (fresh-device model download, cancel and retry) was not run; no reason was
    supplied. The owner accepted it as a validation exception for closing 3.0.8; it is carried
    forward to Phase 3.3 (Voice Model Management). This is not a pass.
  - MR-06/MR-07 stay BLOCKED; MR-30…38 stay DEFERRED to their phases.
  - The MR-18 midnight-crossing method and per-language sub-results were not recorded. This was
    not a repeat of the 71-item Milestone 3.2 checklist.
- Release build smoke test (`npx expo run:ios --device --configuration Release`): **7/7 PASS
  (owner-reported).**
  - Launch without Metro, existing data and cards, new test dream saved, persistence after
    force-quit, English/Chinese switching, on-device Whisper, and no developer menu.
  - The automatic launch by the tooling failed (CoreDeviceError 4000); the manually launched app
    ran normally.
  - The development build was restored afterwards (owner-acknowledged; output not supplied).
  - Not TestFlight or App Store acceptance.
- 3.0.8.4 — Final validation report and documentation closure: **complete** (commit `13d09ec`;
  owner-approved; final independent GitHub review passed).
  - Records the results above.
  - Corrects outdated statements in `README.md` and `CLAUDE.md` (Node.js requirement, test
    commands and counts, status) and the Intel assumption.
  - Updates `docs/dependency-security.md` and the manual checklist statuses.
- Open items carried forward (not part of closing 3.0.8):
  - MR-22 → Phase 3.3;
  - MR-06/MR-07 BLOCKED, MR-30…38 DEFERRED;
  - Japanese transcription and the old Voice Lab deep link, not yet device-tested;
  - Windows Metro, physical iPhone connection and debugger smoke check, for the next Windows
    development session;
  - Phase 3.0.9 security review: done (below); its retained risks carry their own reassessment
    triggers.

**Phase 3.0.9 — Dependency Security Review (complete: reviewed Dec 15, 2026; dispositions approved by
the owner; independent review of the documentation commit `fd47080` passed).** Full record: `docs/dependency-security.md`,
Review 2.
- Audit: `npm audit` and `npm audit --omit=dev` both report 0 critical, 0 high and 6 moderate
  (exit 1); `npm audit --audit-level=high --include=dev` exits 0.
  - Two directly affected packages: `minimatch`, `css-what`.
  - Four propagated entries: `@expo/fingerprint`, `expo`, `css-select`, `react-native-svg`.
- Nothing was fixed, upgraded or overridden. Retained risks are not fixed vulnerabilities.

| Item | Disposition | Reassess when (summary) |
|---|---|---|
| `minimatch` 10.2.6 via `@expo/fingerprint` → `expo` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) | **ACCEPT TEMPORARILY** (renewed). Development tooling only; no mobile runtime exposure found | A compatible fix in `minimatch`, `@expo/fingerprint` or Expo; an Expo SDK upgrade; build cache or fingerprinting enabled; tooling on untrusted input; advisory change |
| `css-what` 6.2.2 via `css-select` → `react-native-svg` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff) | **DEFER UNTIL COMPATIBLE UPDATE**, residual risk temporarily accepted. No reachable path found: the app uses only `SvgXml` with app-generated markup | A compatible patched chain; `react-native-svg` dependency changes; any import of `react-native-svg/css`; externally supplied SVG; Gallery or AI image paths; an Expo SDK upgrade; advisory change |
| ESLint 9.39.5 ("no longer supported" on npm; no advisory) | **DEFER UNTIL COMPATIBLE UPDATE** (Expo's ESLint plugins cap at ESLint 9) | Expo ESLint configuration and plugins support ESLint 10; an ESLint advisory; an Expo SDK upgrade |
| Node.js 22.24.0 in CI | **No immediate change** (current Node.js 22 security release; Node.js 22 support ends 2027-04-30) | A new Node.js 22 security release; plan Node.js 24 before 2027-04-30, subject to Expo and React Native compatibility |
| `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0 (SHA-pinned) | **No immediate change** (latest releases; no advisories found) | A relevant advisory or security release |

- Future Gallery and AI work: SVG security guardrails are in `CLAUDE.md`. No
  `react-native-svg/css`, and no untrusted SVG, without a separate security review.
- Still open: the Windows Metro, iPhone and debugger smoke check (owner, next Windows session).

**Phase 3.0 — Testing Infrastructure: closed** (final independent review of `fd47080` passed).
- Delivered:
  - 486 automated tests (110 suites, 23 files, 25 of them infrastructure tests);
  - the unified commands and the strict `npm run check`;
  - Dream Oasis CI on Linux and Windows with a dependency audit;
  - the historical regression archive (189 checks, 31 files);
  - macOS and iPhone validation;
  - the dependency security review.
- Carried forward:
  - MR-22 → Phase 3.3;
  - MR-06/MR-07 BLOCKED;
  - MR-30…38 to their phases;
  - Japanese transcription and the old Voice Lab deep link, not device-tested;
  - the Windows smoke check;
  - the security reassessment triggers above.
- Phase 3.0.7a stays deferred and optional.
- **Next production phase:** Phase 3.1 — Dream Storage Safety (item C), only with owner approval.

**Phase 3.1 — Dream Storage Safety (in progress).**
- 3.1.1 — Storage architecture and risk audit: **accepted** (read-only; confirmed defect D1: a
  failed or unparsable load showed samples and the next change overwrote the stored collection).
- 3.1.2–3.1.3 — Dream store extraction and safe initialization: **commit `77215cf` passed
  independent source-code review and automated validation** (CI run
  [49929945858](https://github.com/boyuy-666/Dream-Oasis/actions/runs/49929945858): Linux and
  Windows 515/515, security audit passed), subject to the closure follow-up below. **Device
  acceptance is pending** (Phase 3.1 final validation).
  - `src/utils/dreamStore.ts` (`createDreamStore`, React-free, injected storage, same key and
    format). It keeps the ordered change queue, the create and delete in-flight guards, `draftId`
    idempotency and persistence before state. `DreamsContext` is now its React adapter (one
    app-wide store, like `draftStore`).
  - Loading:
    - only `null` is a missing key; the first-launch samples are written before the app opens,
      and a failed write fails the load;
    - a stored `[]` stays an empty collection;
    - an empty string, malformed JSON, non-array JSON, a structurally unusable record (whole load,
      never filtered) or a rejected read all give `failed`: no samples, nothing written, storage
      untouched.
  - Changes (create, edit, delete) and stale-draft checks are refused in the store unless `ready`.
  - Retry reads again: overlapping calls share one read, and a `ready` store is never re-read.
    Closure follow-up (prepared Dec 16, 2026, awaiting approval): the Retry attempt is now
    registered before subscribers are notified, so a subscriber that calls `load()` synchronously
    shares it instead of starting a second read (PS24, PS25).
  - Root layout: the splash hides into a localized error screen (`StorageErrorScreen`, English and
    Simplified Chinese) with Retry. No route is mounted until the dreams are loaded. The message
    says the app has stopped saving to protect the dreams; it makes no claim about the state of
    native storage, which the app cannot verify.
  - Tests: `tests/storage/dream-store.test.js`, PS1–PS25 (31 tests with the closure follow-up),
    including HR-EDIT-07 (PS6) and HR-DEL-10a (PS2, PS7); `check-mapping.tsv` records them, and
    HR-DEL-10b stays deferred to Phase 3.2. These run against the production module with
    `controllableStorage` (an injected failure never changes stored data, so partial native writes
    are not modelled).
  - Not device-validated yet. Open for Phase 3.1 final validation on the iPhone: the error screen,
    the splash handoff, Retry, direct links while loading has failed, and MR-30 (storage read or
    parse failure).
  - Known limitation: a storage read that never settles keeps the splash up indefinitely. There is
    no timeout; this is for later review.
- 3.1.4 — Stored record validation and non-destructive recovery: commit `6b3f411` and the
  date-integrity follow-up `add3e41` **passed independent source-code review and automated
  validation** (CI run [49935705808](https://github.com/boyuy-666/Dream-Oasis/actions/runs/49935705808):
  Linux and Windows 538/538, security audit passed). **Not device-validated.**
  - Record classes:
    - **A. Valid current** and **B. valid legacy** records (no `moods`, `dreamDate`, `title`,
      `details`, `motif` or `draftId`) load unchanged.
    - **C. Display anomalies** load unchanged and are shown safely, never repaired:
      - invalid or absent `dreamDate` falls back to the local day of a valid `createdAt`, else
        **Unknown Date** (English "Unknown Date", Chinese "日期未知"), never today;
      - an unreadable `createdAt` shows Unknown Date in the "Recorded" labels;
      - legacy single `mood`, unknown or mismatched moods, an invalid `motif` and unknown extra
        fields keep the existing fallbacks.
    - **D. Unsafe or ambiguous** records fail the whole load with the existing error screen and
      Retry; the stored value is kept, nothing is filtered, repaired, merged or written:
      - `details` that is not an object, or with wrong-typed `people`, `tags`, `place`,
        `vividness` or `lucid`;
      - a rarity other than common, rare, epic or legendary (unchanged since Phase 1);
      - a non-string `draftId`;
      - duplicate ids or duplicate non-empty `draftId`s.
  - Every change is checked before writing; one that would produce an unsafe collection is
    refused (`DreamIntegrityError`) and nothing is written.
  - Unknown Dates create no calendar entry and no counted day in statistics. Edit shows Unknown
    Date and writes a date only when the user picks one; the date picker then opens on the current
    month with no day selected and Confirm disabled. Valid-date behaviour and statistics are
    unchanged.
  - Date-integrity follow-up:
    - A stored timestamp counts only in the exact form every version wrote
      (`Date#toISOString`, `YYYY-MM-DDTHH:mm:ss.sssZ`) and only if `Date` does not change it.
      This rejects impossible dates such as `2026-02-30T…`, which `Date` would turn into 2 March,
      and other parseable strings such as `"0"`.
    - One rule (`isValidTimestamp`) covers the local-day fallback, the effective date, the
      "Recorded" labels and the existing statistics. Invalid timestamps stay unchanged in storage.
    - The date picker no longer replaces a future selection with today: Confirm accepts only an
      explicit, valid, non-future day (re-checked when pressed). With an Unknown, invalid or
      future existing date it opens with no day selected. Valid dates, Quick and Detailed Record
      behave as before.
  - Tests:
    - PS26–PS33 in `tests/storage/dream-store.test.js`;
    - UD1–UD13 in the new `tests/dreams/unknown-date.test.js` (UD8–UD13 from the follow-up; UD8,
      UD10 and UD11 reproduced the timestamp issue before the fix);
    - DC6 in `tests/i18n/i18n.test.js` updated: it asserted the old future-to-today substitution,
      and now asserts that future dates are refused and never substituted;
    - PS14 revised: duplicate ids and an unknown rarity moved to the refused cases (PS27, PS28),
      as the approved policy requires.
  - Device validation pending until Phase 3.1.7 (final validation): MR-33 (Unknown Date view and
    date correction), the error screen for unsafe records, and the Edit and date-picker behaviour.
- 3.1.5 — Draft recovery and permanent-save reconciliation: **implemented Dec 17, 2026; awaiting
  independent review (not committed); not device-validated.**
  - Defects confirmed and fixed:
    - a failed draft read, or a failed backup of an unreadable draft, started a writable blank
      form (auto-save merely blocked);
    - one backup key: a second unreadable draft overwrote the first backup, and a backup was
      written from what the slot held earlier, without re-checking it;
    - saves never checked the active slot: any draft (a different one, or an unreadable one not
      yet preserved) could be overwritten;
    - `kept` removals were reported as success (recovery Discard, exit Discard), and a failed or
      kept stale-draft cleanup still started a blank writable form;
    - Save did not await `draft.flush()` (and flushed the form from a possibly stale live
      reference), so the dream could be written while the final draft was unconfirmed.
  - Draft slot resolution (`resolveDraftSlot`, `src/utils/draftRecovery.ts`), called by
    `useDreamDraft` before any form is shown:
    - missing key: blank form;
    - readable draft: recovery dialog;
    - readable but empty, or already saved as a dream: retired / removed only if it is still that
      draft, then re-checked;
    - unreadable (empty string, invalid JSON, unsupported version, malformed fields): copied aside
      first, then a blank form;
    - a draft whose only problem is an unusable `updatedAt` now loads and shows Unknown Date
      (HR-DRAFT-22's 13th case changed, DF9);
    - failures (read, backup, cleanup, a slot that keeps changing) show the new Record-level
      error (`DraftUnavailableScreen`, English and Simplified Chinese) with Retry and Back to
      Garden. Returning to Record checks again. The rest of the app keeps working.
  - Gate transitions: `checking` → `recovery` | `editing` | `unavailable`; `unavailable` → Retry or
    next visit → `checking`; recovery Discard `kept` or exit Discard `kept` → `checking` (the slot is
    shown as it is, never reported as removed); a failed discard keeps the dialog and the form.
    A check overtaken by leaving or replacing the form is ignored.
  - Persistence boundary (`src/utils/draftStore.ts`):
    - a save reads the slot first and writes only over an empty slot, its own draft or an
      unreadable draft whose exact text was verified in a backup during this session, otherwise
      `conflict`; a failed read rejects;
    - `retire(draftId)`: a committed draft is never written again (queued saves cancelled);
    - backups: legacy key `dream-oasis:new-dream-draft:unreadable`, then `…:unreadable:2`, `:3`
      and so on. Never overwritten, an identical copy reused, written then read back, no automatic
      deletion or expiry, no UI. Acts only if the slot still holds the same raw text (`changed`
      otherwise). Any read or write failure rejects and keeps the slot blocked.
  - Permanent save (`captureSaveSnapshot`, `saveDreamFromDraft`; Record calls both):
    1. validate; start the save synchronously (a second tap, a pending or background auto-save
       cannot run); capture the exact final form and its `draftId` (pending People and Tags
       committed);
    2. save that snapshot as the draft and wait for storage to confirm it (`superseded` is
       retried; `cancelled`, `conflict` or a failure stop here: no dream is written, the form and
       the previous draft stay, localized error);
    3. `addDream` (production dream store, idempotent per `draftId`); a failure keeps the
       confirmed draft and the form;
    4. retire the draft and remove it only if still owned; `kept` or a failed removal still
       counts as a saved dream (normal reveal navigation), and the stale draft is recognised by
       its `draftId` on the next visit or restart.
  - Tests:
    - DS14–DS21 (store) and DS13 extended through the production dream store, draft store and
      helpers with a restart;
    - DR1–DR21 in the new `tests/storage/draft-recovery.test.js` (production modules, one
      injected storage; DR21 is a source wiring check, not UI validation);
    - DS14 and DS16–DS20 failed against the previous store (reproduction); the hook and screen
      defects were confirmed by source inspection; React is not rendered in tests.
    - Changed expectations: DS1–DS6 and DS10 storage-call sequences include the new ownership
      read before each save (guarantees unchanged); DF9 (HR-DRAFT-22) as above.
  - Limits: only failure-before-mutation is modelled (not partial native writes). The set of
    preserved raw values lives in memory, so after a restart an unreadable draft is matched again
    to its existing backup before reuse. Backups accumulate with no management UI. Device
    validation pending until Phase 3.1.7: MR-31 (draft recovery on the iPhone), the draft error
    screen, Retry and Back to Garden.
- Carried forward:
  - 3.1.6: motif and mood integrity.

Later: long recordings (towards 10 minutes) · unconfirmed transcript recovery · performance testing.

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
- Transcription thread count (2 is the initial setting, not a proven optimum)
- Language-specific transcription retry when auto-detection picks the wrong language (evaluated, not built)
- Production recording limit beyond 60 s (target 10 minutes)
- Which free AI provider / on-device model to use for interpretations
- Whether to add cloud sync
