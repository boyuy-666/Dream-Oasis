# CLAUDE.md — Dream Oasis

AI-powered dream journaling and Dream Card collection app. React Native + Expo (SDK 58.0.25 — do not upgrade or downgrade) + TypeScript + Expo Router. Tested on a physical iPhone through an Expo **development build** (`expo-dev-client`), compiled locally on a Mac.

**Status (Nov 30, 2026):** Development Build migration complete — 18/18 physical iPhone regression tests passed. Next: Voice-to-Text (not started on `main`). Roadmap and done list: `DEVELOPMENT_PLAN.md`.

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
npx expo start --go           # Metro for Expo Go (still fine for JS-only checks)
npm run tunnel       # expo start --tunnel (when LAN does not work)
npm run typecheck    # tsc --noEmit
npm run lint         # expo lint
npx expo export --platform ios --output-dir <tmp>   # verifies the iOS bundle compiles
npx expo run:ios --device     # macOS only: generate ios/, compile with Xcode, install on the iPhone
```
Run `typecheck` and `lint` before declaring any task done.

## Rules
- **Never push to GitHub without the owner's explicit approval.** Develop on the designated feature branch; do not commit unless asked.
- **No paid APIs or services.** Anything AI-related must be free/offline or behind an interface so it can be swapped later. No EAS cloud builds.
- **Development build, Personal Team.** Libraries with native code are allowed only with the owner's approval, and must work with a free Personal Team (no paid-only entitlements such as push notifications). Adding one requires a Mac rebuild.
- Install Expo-managed packages with `npx expo install <pkg>`. If the Expo API is unreachable, take versions from `node_modules/expo/bundledNativeModules.json`.
- Do not create, commit or hand-edit `ios/` or `android/` (Continuous Native Generation; both are gitignored). Only the Mac generates `ios/`, locally, via `npx expo run:ios`. Change native settings through `app.json` / config plugins instead.
- Expo changes every SDK: check https://docs.expo.dev/versions/v58.0.0/ rather than trusting memory.
- Do not overwrite existing files without reading them first.

## Layout
```
src/app/            Expo Router routes only
  _layout.tsx         root: Instrument fonts, splash, DreamsProvider, Stack
  (tabs)/             Garden (index), Record (Quick/Detailed, draft auto-save), Collection, Profile (via Home avatar)
  reveal/[id].tsx     Card reveal (full-screen; float → charge → 3D flip → burst)
  card/[id].tsx       Card detail (iOS modal sheet; Edit, Delete, Share)
  edit/[id].tsx       Edit Dream (full-screen; Unsaved Changes guard)
  calendar.tsx        Dream Calendar (opened from Collection)
src/art/botanical.ts  Night Garden SVG engine: 10 motifs, card back, ornaments, decor
src/components/ui/    AppText, Art, Button, Chip, DreamRow, GlassCard, Icon, Screen, Segmented, StatTile, TextField,
                      MoodSelector, DreamDatePicker, CalendarGrid, GardenDialog, UnsavedChangesDialog,
                      DeleteDreamDialog, RecordExitDraftDialog, DraftRecoveryDialog
src/components/card/  DreamCard (size-aware, rarity treatments), CardBack, CardFlip
src/components/navigation/TabBar.tsx  custom tab bar (hidden on Record)
src/theme/            colors, typography, spacing tokens
src/data/             types, moods (18 emotions; 5 visible + 13 under More), dreamForm, sample dreams
src/store/            DreamsContext (AsyncStorage key `dream-oasis:dreams:v1` — never change; ordered
                      read-modify-write queue; addDream resolves only after storage accepts the record)
                      useDreamDraft (Record auto-save/recovery; key `dream-oasis:new-dream-draft:v1`)
src/utils/            generateCard (rarity/content logic), dreamCreate (validated, draftId-idempotent creation),
                      dreamDraft + draftStore (draft schema, parsing, ordered draft writes), dreamEdit, dreamDelete,
                      moodSelection (1–3 ordered moods, legacy `mood` support), dreamDates (calendar days), dreamView, stats, dates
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
