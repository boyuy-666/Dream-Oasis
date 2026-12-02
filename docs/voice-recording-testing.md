# Voice recording MVP — iPhone test guide (Milestone 3)

Status: Milestone 3 first device QA 64/70 passed (5 failed, 1 not tested). Milestone 3.1 fixes are
implemented and validated in code; **the focused retest below has not been run yet**.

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
- To test the true first-use flow, delete **Small (Q5_1)** in Profile › Voice Lab › Model first
  (development builds only). Base is not used by the production flow.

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
15. English (E1/E2 from `docs/voice-lab-testing.md`) and Mandarin (Z1/Z2) transcribe correctly
    with the matching language selected.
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
29. Delete Small in the Voice Lab, then Speak → setup screen (as after an iOS cache purge).

Regression
30. Quick and Detailed Record, draft recovery, Edit, Delete, Calendar, card reveal and
    Collection behave as before when voice is not used.
31. Release build check (optional, Mac): the Voice Lab is unreachable; Speak works.

## Known limitations
- 60-second recordings in this MVP (10-minute target needs long-recording tests).
- The model is stored in the app cache; iOS may remove it when storage is low (re-download needed).
- Mandarin may come back in Traditional characters; no automatic conversion yet (needs approval
  of a dependency).
- An unconfirmed transcript is lost if the app is terminated.
- Whisper can invent text from silence; the review warns but cannot always tell.
