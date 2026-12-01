# Voice recording MVP — iPhone test guide (Milestone 3)

Status: implemented and validated in code; **not yet tested on the iPhone**.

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
3. Recording: English / 中文 (remembered), live waveform, timer (up to 1:00), **Finish recording**,
   **Cancel**.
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
