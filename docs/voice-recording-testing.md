# Voice recording MVP — iPhone test guide (Milestone 3)

Status: Milestone 3 first device QA 64/70 passed (5 failed, 1 not tested). Milestone 3.1 retest
passed. Milestone 3.2 checklist: 71/71 passed; Chinese chip QA 7/7; final Chinese typography QA
8/8; Phase 1 (Voice Lab removal) physical-device regression 22/22 (all reported by the product
owner). Merged into `main` in Phase 2.

Not yet tested after the Voice Lab removal (do not count as passed): P6 (model download on a fresh
device, download cancel / retry), the Japanese part of P4, and P2 (old Voice Lab deep link).
Repeatable download/deletion testing needs the model management planned for Phase 3.

## Phase 1 regression (Voice Lab removed)

Pull, reload Metro (no Mac rebuild: no native change). The Voice Lab is gone, so the model can no
longer be deleted from inside the app; first-use checks need a device without the model (a fresh
install loses local dreams — use a test device or skip them).
P1. Profile: no Voice Lab row in English or Chinese; Settings › Language, stats and About as before.
P2. Opening `dreamoasis://dev/voice-lab` (an old Lab link, e.g. from Safari) shows Expo Router's
    "Unmatched Route" screen, never a diagnostic screen; going back returns to the app.
P3. Speak with the model already downloaded → recording starts directly (no setup screen, no
    re-download); the existing Small model still works.
P4. English speech → English text; Mandarin → Simplified Chinese; Japanese stays Japanese.
P5. Cancel, Retry, Record again, background during recording / transcription, Add to dream,
    Discard: all as in the Milestone 3.2 checklist.
P6. (Device without the model) Speak → setup → download (~190 MB) → verification → recording;
    cancel and retry the download; airplane mode → calm error, writing still works.
P7. Existing dreams, cards, rarities, drafts and the language setting are unchanged after the
    update; Calendar, Collection, Edit, Delete and reveal work in both languages.

## Milestone 3.2.1 visual retest (Chinese typography)

Pull, reload Metro (no rebuild), set Profile › Language › 简体中文; compare with the earlier screenshots.
V1. Garden: 下午好，/ 造梦人 is about 20% smaller, the two lines sit closer, the pink accent is kept;
    the intro paragraph is slightly smaller.
V2. Garden: 昨夜给你留下了什么？ is on one line, clear of the botanical artwork; Record a dream and the
    detailed-entry link work as before.
V3. Collection: 你的夜之花园 on one line, smaller, balanced against the large count (count unchanged);
    the rarity chips are smaller and tighter, and the last chip (普通) is reachable by scrolling.
V4. Collection grid: Chinese card titles ≈ 17–18 pt, at most 2 lines; nothing leaves the frame.
V5. Card detail / reveal: title, Reflection and dream text comfortable, not oversized; long titles
    complete in the detail view.
V6. Profile, Record (writing area, mood chips, buttons), Calendar, Edit, dialogs and the voice sheet:
    no oversized Chinese, no clipped text, buttons the same height as in English.
V7. Switch to English: every screen looks exactly as before Milestone 3.2.1.
V8. Settings › Accessibility › Larger Text: Chinese text still scales; nothing overlaps.

Device-driven corrections
V9. Garden: 昨夜给你留下了什么？ on one line at the standard text size, clear of the bloom; with Larger
    Text it may wrap, but only as 昨夜给你 / 留下了什么？ (never an isolated 么？). The intro and the CTA
    body break between sentences. The 30 pt greeting is unchanged.
V10. Record › Quick, empty: the Chinese placeholder uses the Chinese font (not the serif), ≈ 17 pt;
     typing Chinese stays 17 pt with no jump; typing with pinyin composes normally (no lost or
     duplicated characters, no cursor jump). Title field ≈ 15 pt. In English the placeholder and
     typing look exactly as before.
V11. Record: heading ≈ 24 pt; Quick/Detailed labels 14 pt Medium; Speak and sample 13 pt; tap
     More and scroll to the end: every mood is fully visible above the save bar and tappable
     (also in Detailed and in Edit).
V12. Date picker in Chinese: title, month, subtitle and weekday labels smaller; rows slightly
     denser but easy to tap; future days still disabled; with Larger Text the dialog scrolls instead
     of overflowing. English picker unchanged.

Final Chinese sizes (after visual QA 7/7)
V13. Garden: latest dream title 18 pt; 昨夜给你留下了什么？ 18 pt (still one line, natural wrap with
     Larger Text); “或者写一篇详细记录” 15 pt, link and text the same size; recent dream titles 18 pt;
     Reflection quote 15 pt; greeting unchanged (30 pt).
V14. Record (Quick and Detailed): 语音 and 使用示例梦境 13 pt; emotion, symbol and More chips still 12.5 pt.
V15. Collection: 全部 / 传说 / 史诗 / 稀有 / 普通 13 pt, counts unchanged. Calendar dream rows unchanged.
     English: every screen as before.

## Milestone 3.2 checklist (language, typography, automatic detection)

Setup: pull `feature/voice-to-text`, `npx expo start --dev-client`, reload. No Mac rebuild is
needed (no native change). Have at least one older dream with a generated title, one with a custom
title, one written in Chinese, and one long-titled dream.

Language
L1. Delete the app's data (or a fresh install) on an iPhone set to Chinese → the app opens in
    English (device language is not followed).
L2. Profile: the header is fully visible below the status bar / Dynamic Island (no overlap);
    Settings › Language shows "English ›"; the sheet lists English and 简体中文 with a check on the
    current one; VoiceOver reads them as selectable options.
L3. Choose 简体中文 → every visible text changes at once (tab bar, Garden, Record, Collection,
    Calendar, card detail, reveal, Edit, dialogs, Profile), without leaving Profile or losing
    anything. Kill and reopen → still Chinese. Switch back → English, also persisted.
L4. With a half-written Record draft and an open Edit form (unsaved changes), switch language →
    the text you typed, the moods and the draft are untouched; the unsaved-changes guard still works.
    Trigger a validation message on Record (save with no feeling), switch language in Profile,
    return → the message is shown in the new language. "Use a sample dream" inserts the sample in
    the current language.
L5. Switch languages quickly 5–6 times, then kill and reopen → the last choice is the one shown.
L6. VoiceOver in Chinese: tab buttons, mood chips, calendar days, card actions and dialogs read in
    Chinese.
Content and cards
L7. In Chinese: a generated title ("The Water Reverie") reads 水之遐想; a custom title, the dream
    text, people, place and custom tags are shown exactly as written; built-in tags, element,
    emotions and rarity are Chinese; the Reflection of a new card is Chinese; an edited Reflection
    (if any) stays as written. Rarity, card number and artwork are identical in both languages.
L8. Dates: detail shows "梦见于 2026年12月1日" and "记录于 2026年12月2日 · 15:41"; English shows
    "Dreamed on December 1, 2026" and "Recorded December 2, 2026 · 3:41 PM". The dream date never
    moves by a day (check a dream recorded shortly after midnight).
L9. Calendar in Chinese: month "2026年12月", weekday header 一 … 日 (Monday first), day selection
    and "today" behave as before.
Typography and layout (visual — owner judgement)
L10. Chinese text uses the system Chinese font, never italic, no letter spacing, comfortable
     line height; Chinese dream text in the English UI looks the same (detection is by text). An
     English dream with one Chinese word keeps its English (Instrument) typography; Japanese text
     (with kana) uses the Japanese system font.
L11. Detail title of a Chinese dream ≈ 28 pt; card titles ≈ 22–24 pt; mixed Chinese/English
     titles look balanced.
L12. A long title (English, Chinese and mixed) wraps to at most 2 lines on the card (ellipsis),
     the Reflection preview drops to one line, and Element / Emotion and the date stay inside the
     frame on the detail, reveal and Collection cards; the detail screen shows the full title.
L13. Card back tagline: "a dream is growing" / 一个梦正在生长 (system Chinese font); the brand ring is unchanged.
Voice (automatic language detection)
L14. With the UI in English, speak Mandarin → the review shows Simplified Chinese characters
     (never Traditional); do the same with the UI in Chinese. With the UI in Chinese, speak
     English → English, not a translation. Mixed Mandarin with English words → English words kept.
     No language selector on the recording screen; the caption says the language is detected
     automatically.
L14a. In the review, type or paste Traditional characters (e.g. 圖書館) → they stay exactly as
     typed after Add to dream. Existing dreams and drafts containing Traditional characters are
     unchanged.
L14b. (If you can) speak Japanese → kana and kanji are kept as Japanese (no 图书馆-style
     simplification).
L15. Tap Speak and swipe home while "Getting ready…" (especially right after closing a previous
     voice screen) → on return "Recording didn't start"; the microphone indicator never appeared
     while in the background and recording starts only when you tap.
L16. Finish a recording, Cancel the transcription and tap Try again at once → transcription runs
     once; if the previous one is still finishing, "Still finishing the last transcription" with
     Try again / Close, and Try again works shortly after (no crash, no duplicate text).
L17. Regression: R1–R14 below and Quick/Detailed Record without voice, draft recovery, Edit,
     Delete, Calendar, reveal and Collection behave as before in both languages.

## Milestone 3.1 focused retest

Setup: pull `feature/voice-to-text`, `npx expo start --dev-client`, reload (no Mac rebuild). Keep
Small downloaded unless a step says otherwise.

Previously failed
R1. Quick Record › Speak › record 3–5 s › **Cancel** → the voice screen closes immediately, back on
    the dream form; text, title, moods unchanged; microphone indicator disappears. Repeat with the
    ✕ button and (if available) a swipe/back gesture.
R2. Record › Finish › tap **Cancel** while "Turning your words into text…" → "Transcription stopped"
    → **Try again** → the same recording is transcribed (no new recording, no "stopped" again).
R3. As R2, but after Cancel tap **Record again** → "Getting ready…" for at most a moment, then
    recording starts; finish → the new recording is transcribed (not the old one).
R4. Recording › swipe home after 3–5 s › wait 5 s › return → transcription runs and the review
    appears; the microphone did not restart by itself.
R5. Finish recording › while transcribing swipe home › wait 5 s › return → "Paused", then it
    continues by itself and shows the review (no "stopped" or error screen).

New checks
R6. Tap Speak and swipe home immediately (before the timer starts) › return → "Recording didn't
    start" with Start recording / Back to writing; nothing records until you tap.
R7. Close the voice screen during transcription and tap Speak again right away → "Getting ready…",
    then recording; if the previous cleanup takes too long, "Still finishing the last recording"
    with Try again / Close (no crash, no overlapping recording).
R8. Rapidly swipe home and back 3–4 times during transcription → exactly one review appears.
R9. Background during "Preparing voice recognition…" (first transcription after opening the app) →
    returns to "Paused", then completes.
R10. Add to dream → text appended once (try tapping repeatedly); draft saved; Discard/✕ leave the
     dream untouched.

Language and UI
R11. Profile › Language › 简体中文 → open Speak: all voice text, buttons, errors and VoiceOver labels
     are Chinese; no English / 中文 selector on the recording screen; speaking Chinese is
     transcribed as Chinese (script may be Traditional — conversion is pending). Switch back to
     English and repeat with English speech.
R12. Fresh install or deleted model: setup shows "Enable voice recording", "Download · 190 MB",
     free space in GB (e.g. "69.2 GB available"), Maybe later; progress, cancel, retry and
     Continue writing still work.
R13. Recording: timer reads 00:01, 00:02 …; the waveform follows your voice, settles flat in
     silence, and looks smooth; with Settings › Accessibility › Reduce Motion on it updates without
     gliding. Finish/Cancel reachable; 60 s limit still stops automatically.
R14. Regression: Quick/Detailed Record without voice, draft recovery, Edit, Delete, Calendar, card
     reveal and Collection behave as before.

## Setup
- No Mac rebuild: Milestone 3 is JavaScript only and uses native code already in the Milestone 1
  development build (whisper.rn, expo-audio, expo-file-system). Pull `feature/voice-to-text` on
  Windows, run `npx expo start --dev-client`, reload the app. Rebuild only if the 7-day Personal
  Team build expired.
- To test the true first-use flow, use a device without the model (the Voice Lab, which could
  delete it, was removed in Phase 1). Small Q5_1 is the only model.

## Flow
Record (Quick or Detailed) › **Speak** (under the dream text) opens the voice sheet:
1. Model ready → recording starts right away (first time: iOS microphone prompt).
2. Model missing → setup screen: on-device and offline explanation, ~190 MB one-time download,
   **Download** / **Maybe later**. During the download: real MB progress, **Continue writing**
   (closes the sheet; the download keeps going) and **Cancel download**. Then "Checking the
   download…" (SHA-256) → "Voice recording is ready" → **Start recording**.
3. Recording: language follows Profile › Language; live waveform, timer (00:00 up to 01:00),
   **Finish recording**, **Cancel**.
4. After Finish: "Loading the voice model…" → "Transcribing on this iPhone…" (breathing glow, no
   percentage) → review.
5. Review: edit the text → **Add to dream** (appends a new paragraph), **Record again**,
   **Transcribe again** (uses the selected language), **Discard**.

## Checklist

First use and model
1. Missing model: Speak shows the setup screen; nothing downloads until Download is tapped.
2. Maybe later closes the sheet; the dream text and form are unchanged.
3. Download shows increasing MB progress, then "Checking the download…", then ready.
4. Cancel download mid-way → back to the setup screen; Download again starts from 0.
5. Airplane Mode before Download → clear "needs an internet connection" error; Try again works
   once online.
6. Start a download, tap Continue writing, keep typing; reopen Speak → progress continues.
7. With the model ready, Speak opens recording directly (no setup screen).
8. Airplane Mode with the model ready: recording and transcription work fully offline.

Recording
9. First Speak asks for the microphone; Don't Allow → "Microphone access is off" with Open
   Settings; allow in Settings, return, Try again → recording works.
10. The waveform moves with your voice and drops to a flat line when you are silent.
11. Timer counts up; at 0:50 it warns; at 1:00 it stops by itself and transcription starts.
12. Cancel while recording closes the sheet; the orange microphone indicator disappears.
13. Very short recording (< 0.5 s) → "too short" with Try again.
14. Rapid Speak → Cancel → Speak → Finish ten times: no stuck state or stuck microphone indicator.

Transcription and review
15. English and Mandarin speech transcribe correctly (the language is detected automatically).
16. Cancel during "Transcribing…" → "Transcription stopped" with Try again; Try again works
    without recording again.
17. Silent recording (say nothing for 5 s) → "No words came through", or a review with the
    "very quiet" warning.
18. Edit the transcript, Add to dream → text appears after the existing text as a new paragraph;
    title, moods, date, people, tags, place, vividness and lucid are unchanged.
19. Empty dream text + Add to dream → the transcript becomes the text (no leading blank lines).
20. Tap Add to dream several times quickly → the text is added once.
21. Discard / Close (✕) from review → dream text unchanged.
22. After adding, "Draft saved" appears; force-quit and reopen Record → draft recovery includes
    the added text.
23. The dream is not saved or submitted automatically; Save & reveal still works as before.

Interruptions and resources
24. Home-swipe during recording → recording stops; on return, transcription runs.
25. Home-swipe during transcription → on return it continues ("Paused" while away) and finishes.
26. Siri or a call during recording → "Recording didn't work" (stopped unexpectedly), no crash.
27. Close the sheet (✕) during transcription, immediately tap Speak again → it waits briefly,
    then records normally.
28. Play music in another app, record, finish → the other app can resume; app sounds still
    respect the silent switch.
29. (Device without the model, e.g. after an iOS cache purge) Speak → setup screen.

Regression
30. Quick and Detailed Record, draft recovery, Edit, Delete, Calendar, card reveal and
    Collection behave as before when voice is not used.
31. Release build check (optional, Mac): Speak works; there is no diagnostic screen.

## Known limitations
- 60-second recordings in this MVP (10-minute target needs long-recording tests).
- The model is stored in the app cache; iOS may remove it when storage is low (re-download needed).
- Mandarin may come back in Traditional characters; no automatic conversion yet (needs approval
  of a dependency).
- An unconfirmed transcript is lost if the app is terminated.
- Whisper can invent text from silence; the review warns but cannot always tell.
