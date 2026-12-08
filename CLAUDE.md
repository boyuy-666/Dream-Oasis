# CLAUDE.md — Dream Oasis

AI-powered dream journaling and Dream Card collection app. React Native + Expo (SDK 58.0.25 — do not upgrade or downgrade) + TypeScript + Expo Router. Tested on a physical iPhone through an Expo **development build** (`expo-dev-client`), compiled locally on a Mac.

**Status (Dec 7, 2026):** `main` holds the accepted on-device Voice-to-Text MVP (Whisper Small Q5_1 via whisper.rn, on-demand verified model download, automatic English/Mandarin detection, offline OpenCC Simplified Chinese conversion), whole-app English / Simplified Chinese localization and the accepted Chinese typography, merged from `feature/voice-to-text` in Phase 2 (branch kept). Acceptance: 323/323 automated tests; Milestone 3.2 functional QA 71/71; Chinese chip QA 7/7; final Chinese typography QA 8/8; Phase 1 (Voice Lab removal) device regression 22/22; earlier Development Build migration 18/18. Not yet retested: fresh-device model download and download cancel/retry after the Voice Lab removal; Japanese transcription; old Voice Lab deep link. Next: Phase 3 production cleanup on `fix/production-cleanup` (planned only — model management, no seeded sample dreams, storage read-failure safety, legacy cleanup; do not start without approval). Roadmap and done list: `DEVELOPMENT_PLAN.md`.

## Workflow (hybrid, verified)
| Where | Role |
|---|---|
| **Windows** | Primary development with Claude: edit code, `typecheck`, `lint`, run Metro. |
| **GitHub** | The only sync between machines. Push from Windows, pull on the Mac. |
| **macOS** (Xcode 27.2) | Local iOS compilation only: `npx expo run:ios --device` generates `ios/` locally and installs the development build. |
| **iPhone** | Runs the development build and loads JavaScript from Metro (verified with Metro on Windows). |

- Signing uses a free Apple **Personal Team**. No EAS cloud builds, no paid Apple Developer Program, no paid services.
- Rebuild on the Mac only when native code changes (a native dependency, an `app.json` plugin/permission/identifier, or the Expo SDK). JavaScript/TypeScript changes only need Metro: reload the app.
- Personal Team builds expire after 7 days; rebuild on the Mac to keep testing.

## Commands
```bash
npx expo start --dev-client   # Metro for the development build on the iPhone (default for `npm start` now)
npx expo start --go           # Metro for Expo Go (JS-only checks; no voice-to-text: whisper.rn and the mic stream are native)
npm run tunnel       # expo start --tunnel (when LAN does not work)
npm run typecheck    # tsc --noEmit
npm run lint         # expo lint
npm run test:voice   # voice logic tests (node:test, Node 22+, no extra dependencies)
npx expo export --platform ios --output-dir <tmp>   # verifies the iOS bundle compiles
npx expo run:ios --device     # macOS only: generate ios/, compile with Xcode, install on the iPhone
```
Run `typecheck` and `lint` (and `test:voice` for anything under `src/voice/`, `src/i18n/`, `src/theme/cjk.ts`, card layout or date formatting) before declaring any task done.

## Rules
- **Never push to GitHub without the owner's explicit approval.** Develop on the designated feature branch; do not commit unless asked.
- **No paid APIs or services.** Anything AI-related must be free/offline or behind an interface so it can be swapped later. No EAS cloud builds.
- **Development build, Personal Team.** Libraries with native code are allowed only with the owner's approval, and must work with a free Personal Team (no paid-only entitlements such as push notifications). Adding one requires a Mac rebuild.
- Install Expo-managed packages with `npx expo install <pkg>`. If the Expo API is unreachable, take versions from `node_modules/expo/bundledNativeModules.json`.
- Do not create, commit or hand-edit `ios/` or `android/` (Continuous Native Generation; both are gitignored). Only the Mac generates `ios/`, locally, via `npx expo run:ios`. Change native settings through `app.json` / config plugins instead.
- Expo changes every SDK: check https://docs.expo.dev/versions/v58.0.0/ rather than trusting memory.

## Voice-to-Text rules (`src/voice/`)
- Product decisions: **Whisper Small Q5_1 (multilingual) is the only production model** (`PRODUCTION_MODEL_ID`), downloaded on demand after the user confirms (~190 MB), never bundled; it is the only model in the catalog (`WhisperModelId = 'small-q5_1'`). Record first, transcribe after the recording ends; never live/incremental inference. English and Mandarin.
- Production flow: Record's **Speak** button → `ui/VoiceSheet.tsx` → `flow/voiceFlow.ts` (setup routing, recording, automatic transcription with 2 threads, review) with `flow/modelSetup.ts` (app-wide download/verify state). The dream form changes only on **Add to dream**, via `addDictationToForm` (appends a paragraph; never replaces text or touches other fields).
- Recognition language: Whisper auto-detects (`language: 'auto'`, `translate: false`, `maxThreads: 2`; whisper.rn treats an empty language as "en", so always pass `'auto'` explicitly). These are fixed in `PRODUCTION_RECOGNITION` (`flow/voiceFlow.ts`; `VoiceFlow` accepts no language or thread override) and `engine/whisperEngine.ts` (always `translate: false`). Never translate. No production language selector and no language-specific retry; the detected language is kept on the review state for diagnostics only.
- Chinese script: `voice/scriptConversion.ts` converts a new transcript that Whisper detected as Chinese (`zh`/`yue`, no kana or Hangul in the text) from Traditional to Simplified characters with `opencc-js` 1.4.2 (`opencc-js/t2cn` only, `tw` → `cn`, characters only — no vocabulary replacement), once, before the editable review. `rawText` keeps Whisper's output for the session; user edits, saved dreams and drafts are never converted; independent of the UI language; on failure the original is shown (`scriptConversion: 'failed'`). Licence notices: `THIRD_PARTY_NOTICES.md`. `voice/preferences.ts` (`dream-oasis:voice-language:v1`) is legacy: nothing reads it (removal deferred to a later phase).
- Engine access goes through one serial queue (`engine/serialEngine.ts`, `getSpeechEngine()`): whisper.rn's abort hits whichever job is active, so never start native work outside the queue and never call a raw engine's `stop()` yourself.
- Dismissal: every exit of the voice flow ends in `closed`; `flow/sheetBinding.ts` delivers a confirmed text once, then dismisses once. Never start new native work while earlier cleanup is unresolved — wait (bounded), then show the busy state.
- On-device only: `whisper.rn` 0.7.4 (whisper.cpp, Metal). No cloud transcription, no audio uploads. Models and audio are accepted only as local `file://` paths.
- Models: official `ggerganov/whisper.cpp` on Hugging Face, pinned to revision `5359861c739e955e79d9a303bcbc70fb988958b1`; exact byte size and SHA-256 per file live in `src/voice/models/catalog.ts` and are verified after every download. Never point at `main` or skip verification.
- Storage: `Paths.cache/voice-models` (iOS `Library/Caches`): excluded from iCloud backup, but iOS may purge it at any time. Call `ModelManager.prepareForLoad()` before every model initialization; never trust a remembered status. A purged model reports `evicted` and needs a re-download (internet required); manual dream recording must keep working without it.
- Model deletion only touches files inside `voice-models`; never clear other caches or user data.
- Import `whisper.rn` as in `engine/whisperEngine.ts`: types from `whisper.rn/lib/typescript/index` (type-only) and runtime `require('whisper.rn/index')` (the package exports only sub-paths). It needs the `buffer` package (pure JS).
- Microphone audio: `audio/expoAudioCapture.ts` (expo-audio `AudioStream`, 16 kHz mono int16) behind the `CaptureDriver` interface; `RecordingSession` owns permission, limits (60 s), interruption and background handling. Ask for microphone permission only when recording starts.
- Recordings are temporary: PCM in memory; WAV files only in `Paths.cache/voice-recordings` (`rec-<ms>-<8 chars>.wav`), written for a transcription and released (deleted) only after the native transcription has settled. Use the shared `getRecordingStore()`; its `cleanup()` never deletes an in-use file. Never store recordings in Documents, AsyncStorage or the photo library, never upload them, and never log speech or transcripts.
- The development Voice Lab was removed in Phase 1 together with its exclusive infrastructure: the Base Q5_1 model, the Base/Small comparison runner, WER/CER scoring, engine benchmarking (`bench`, `BenchmarkResult`), Lab-only errors and labels, and the JFK sample audio. Its last state is archived at commit `1266bf7` (annotated tag `archive/voice-lab`). Don't reintroduce diagnostic screens, extra models, benchmarking or comparison code into the app; model-manager tests use Small Q5_1 as their fixture.
- Do not overwrite existing files without reading them first.

## Language
- App UI locale: `en` (default) and `zh-Hans`, chosen in Profile › Settings › Language. English is the default on every install: never read the device language and offer no System Default. Changes apply immediately (no restart, no navigation/form/draft reset). Key `dream-oasis:app-locale:v1` (never change); `locale.ts` is pure, with latest-wins ordered writes (`createLocalePersistence`); `localeStore.ts` (`useAppLocale()`, `setAppLocale`, `loadLocale` before the splash hides).
- All user-visible text, including accessibility labels/hints, comes from the typed catalogues `i18n/messages/en.ts` (source; `Messages` type) and `zh-Hans.ts` (must satisfy `Messages`: no missing/extra keys). In components use `const { locale, t, v } = useI18n()` (`t` app messages, `v` voice strings). Interpolation and counts are functions in the catalogue. No hardcoded UI strings in production code. Internal English strings (e.g. `EMPTY_MOODS_ERROR`) are sentinels: map them to `t` before showing.
- Domain values: translate only at display time with `i18n/domain.ts` (rarity, moods, elements, symbols/built-in tags, generated titles, Reflection). Template text is translated only on an exact template match; user content (dream text, custom titles, people, places, custom tags, edited Reflections) is always shown as stored. Never store translated values, never translate ids. Keep `domain.ts` in sync with `generateCard` (tests enforce coverage).
- Messages kept in state (validation/save errors) use `useMessageState()` (`i18n/useMessageState.ts`): store a reference `(m) => m.record.textError`, not translated text, so a visible message follows a language change.
- Dates: use the locale-aware helpers in `utils/dreamDates.ts` (date keys, from their own components — never through UTC) and `utils/dates.ts` (timestamps, local time); pass `locale`. No AI or cloud translation. Traditional→Simplified conversion of voice transcripts uses `opencc-js` 1.4.2 (approved, pinned exactly; see Voice-to-Text rules); don't use it on stored user content.

## CJK typography
- `theme/cjk.ts`: CJK styling is chosen from the text itself, not the UI locale (`i18n/script.ts`: `cjkDominantScript` — at least one CJK character per four Latin letters, so mostly-English text keeps the Latin typography). iOS system font per script: `PingFang SC` (Chinese; Han-only text counts as Chinese), `Hiragino Sans` (Japanese, kana present), `Apple SD Gothic Neo` (Korean); no bundled CJK font. Never italic. Chinese weights: Regular 400 for large headings (greeting, page titles, dream card titles), body text and the Reflection; Medium 500 for section headings and buttons (`CJK_VARIANT_WEIGHT`, `cjkWeight` prop); Semibold 600 only for deliberate emphasis (semibold/bold body styles); Japanese/Korean keep their family weights. Letter spacing 0, no uppercase. Sizes are semantic (`cjkFontSize`: piecewise curves from the Latin size, large text reduced most — hero 40 → 30, title 30 → 26, heading 22 → 21, body/button 16 → 15, ≤ 14 pt body text unchanged); line height 1.25× large titles (≥ 26) / 1.3× titles / 1.6× paragraphs / 1.4× UI. `AppText` (optional `cjkRole`, and `cjkSize` for a layout-specific CJK size that never affects Latin text) and `TextField` apply it automatically; don't hand-roll CJK styles elsewhere. `TextField` decides from `inputTypographyText(value, placeholder)` (the placeholder while the value is empty or whitespace — `??` is wrong here, `''` is not nullish); CJK dream inputs (multiline) use one consistent 17 pt (`CJK_DREAM_INPUT_SIZE`).
- Natural wrapping of short catalogue texts: a translation may mark its preferred break with `BREAK_HINT` (zero-width space, `i18n/lineBreak.ts`, written as the `\u200B` escape); render it with `BalancedText`, which breaks at the hint only when the device actually wraps the text. Never on user content. English tokens in `theme/typography.ts` are unchanged by CJK work.
- Dream Card text layout rules live in `components/card/cardLayout.ts` (title ≤ 2 lines on the card, truncated only there; the Reflection preview drops to 1 line when the title renders on 2 — measured with `onTextLayout`, `cardBodyLayout` — and is the only body row allowed to shrink). The detail view always shows the full title.

## Layout
```
src/app/            Expo Router routes only
  _layout.tsx         root: Instrument fonts, splash, DreamsProvider, Stack
  (tabs)/             Garden (index), Record (Quick/Detailed, draft auto-save, Speak → voice sheet), Collection, Profile (via Home avatar)
  reveal/[id].tsx     Card reveal (full-screen; float → charge → 3D flip → burst)
  card/[id].tsx       Card detail (iOS modal sheet; Edit, Delete, Share)
  edit/[id].tsx       Edit Dream (full-screen; Unsaved Changes guard)
  calendar.tsx        Dream Calendar (opened from Collection)
src/art/botanical.ts  Night Garden SVG engine: 10 motifs, card back, ornaments, decor
src/components/ui/    AppText (auto CJK), Art, Button, Chip, DreamRow, GlassCard, Icon, Screen, Segmented, StatTile, TextField,
                      MoodSelector, DreamDatePicker, CalendarGrid, GardenDialog, UnsavedChangesDialog,
                      DeleteDreamDialog, RecordExitDraftDialog, DraftRecoveryDialog, LanguageSheet
src/components/card/  DreamCard (size-aware, rarity treatments), cardLayout (title/reflection layout rules), CardBack, CardFlip
src/components/navigation/TabBar.tsx  custom tab bar (hidden on Record)
src/theme/            colors, typography, spacing tokens, cjk (CJK typography)
src/data/             types, moods (18 emotions; 5 visible + 13 under More), dreamForm, sample dreams
src/store/            DreamsContext (AsyncStorage key `dream-oasis:dreams:v1` — never change; ordered
                      read-modify-write queue; addDream resolves only after storage accepts the record)
                      useDreamDraft (Record auto-save/recovery; key `dream-oasis:new-dream-draft:v1`)
src/utils/            generateCard (rarity/content logic), dreamCreate (validated, draftId-idempotent creation),
                      dreamDraft + draftStore (draft schema, parsing, ordered draft writes), dreamEdit, dreamDelete,
                      moodSelection (1–3 ordered moods, legacy `mood` support), dreamDates (calendar days), dreamView, stats, dates
src/i18n/             locale + localeStore (app language), messages/ (en, zh-Hans typed catalogues), useI18n, useMessageState,
                      domain (display labels for stored values), script (CJK script detection), format, voiceStrings
src/voice/            On-device speech: engine/ (SpeechEngine interface, WhisperEngine), models/ (catalog, ModelManager,
                      expo-file-system adapter), audio/ (capture driver, RecordingSession, PCM/WAV, temp recordings),
                      engine/serialEngine (one queue for all native work), flow/ (modelSetup, voiceFlow, sheetBinding),
                      ui/ (VoiceSheet, Waveform, waveformShape), transcript (clean/append), scriptConversion (OpenCC t2cn), preferences,
                      errors, runtime (shared instances)
tests/voice/          node:test suites (`npm run test:voice`): voice, lifecycle, locale, i18n (keys, domain, dates, CJK, card layout),
                      script conversion, production recognition settings, Whisper engine adapter (whisper-engine);
                      register.js loads TS + `@/`
docs/voice-recording-testing.md  iPhone procedure for the production voice recording MVP
Dream-Oasis-UI-Prototype/  (only on branch prototype/night-garden-ui) approved HTML reference
```
Import with the `@/` alias (maps to `src/`).

## Data rules
- Stored dreams are never rewritten. Card display fields (motif, card number, element/emotion labels) are derived in `utils/dreamView.ts`.
- New optional fields (`title`, `details`) are additive; keep older records valid.
- `generateCard` owns rarity and generated content — UI work must not change it.
- An unfinished new dream is a local draft only (never a Dream, card or rarity roll). A saved dream keeps its `draftId`, so a retried or interrupted save never duplicates or re-rolls.
- Rarity is rolled once with `Math.random()` when a dream is created (common 50% · rare 32% · epic 14% · legendary 4%, `RARITY_ODDS`) and stored in `card.rarity`. Never re-roll or recompute rarity for an existing dream.

## Design system — Night Garden (approved)
Nocturnal botanical sanctuary: moss-black calm, moth-paper type, rare bioluminescent glow, night-bloom flowers. No celestial/astrology clichés, no neon overload.

| Token (`colors.*`) | Hex | Use |
|---|---|---|
| `mossNight` / `bg` | `#0F1613` | Background |
| `greenhouse` / `surface` | `#18221E` | Surfaces, sheets |
| `mothPaper` / `text` | `#ECE7DA` | Primary text, selected chips |
| `glow` / `accent` | `#C9E86B` | Primary action, focus, legendary — use sparingly |
| `nightBloom` | `#E8A0AE` | Flowers, epic rarity, name accent |
| `lichen` / `textSecondary` | `#A9B3A7` | Secondary text |
| `fern` / `border` | `#2F3E36` | Lines and borders |

Derived: `surfaceSunk #131B17` (inputs), `surfaceRaised #1D2924`, `borderStrong #3C5045`, `textMuted #7E8A80` (5.1:1), `onAccent #14200F`, `danger #F2A7A0`.
Type: display **Instrument Serif** (`fonts.display`, `fonts.displayItalic`), body **Instrument Sans** (`fonts.body*`). Use `type.*` variants via `<AppText variant>`.
Rarity is shown by frame + finish, not only colour: common hairline; rare double rule + leaf sprigs; epic night-bloom vines + pearl sheen; legendary gradient frame, full vines, moving foil.
Rules: semantic tokens only (raw hex allowed only inside `src/theme` and the art engine). Glows are radial gradients, not blur filters. Animations use RN `Animated` with `useNativeDriver: true` and respect Reduce Motion. Keep text contrast ≥ 4.5:1.

## Lint notes
React Compiler lint rules are on: don't read/write refs during render (hold `Animated.Value` in `useState(() => ...)`) and keep render pure. RN 0.88: no `StyleSheet.absoluteFillObject`; type host refs with `HostInstance`. Custom tab bars receive `emitter` + `navigateToTab` (no `navigation`).
