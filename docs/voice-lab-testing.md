# Voice Lab — Microphone Test on the iPhone (Milestone 2)

Development builds only. The Voice Lab is not reachable in release builds and nothing here is
shown to normal users.

## Before you start
- No Mac rebuild is needed for Milestone 2: it uses `expo-audio`'s `AudioStream`, which is already
  compiled into the Milestone 1 development build. Start Metro on Windows
  (`npx expo start --dev-client`) and reload the app. Rebuild on the Mac only if the 7-day Personal
  Team build has expired.
- Download **Base (Q5_1)** and **Small (Q5_1)** in the Voice Lab's Model card while online.
  After that, transcription works fully offline.
- Quiet room, phone on a table ~30 cm from your mouth, normal speaking voice, no headset (use the
  built-in microphone unless a test says otherwise).

## Where it is
Garden › avatar (Profile) › **Voice Lab** (dashed "Development only" row) › scroll to
**Microphone test** (last card).

## Controls
| Control | What it does |
|---|---|
| English / 中文 | Language passed to Whisper (`en` / `zh`) and the scoring metric (WER / CER). |
| Base / Small | Model for **Transcribe**. Status row says whether it is ready on this iPhone. |
| Microphone | Current permission: Not asked yet / Allowed / Not allowed (· change in Settings). The prompt appears only when you press **Start recording**. |
| Threads | Fixed at 2 for this milestone (initial test setting, not a proven optimum). |
| Temporary WAV files | Recording files in the app cache. Should read **0** whenever nothing is being transcribed. |
| Start recording / Stop / Cancel | Record up to 60 s. Stop keeps the audio; Cancel discards it. |
| Timer and level meter | Elapsed time vs. the 60 s limit; diagnostic input level (dB scale, not calibrated). |
| Transcribe with … | Transcribes the recording with the selected model (reuses it if already loaded). |
| Compare Base and Small | Same recording, language and threads: releases any model, loads Base, transcribes, releases, loads Small, transcribes, releases. |
| Reference text | Optional. Type exactly what you read; the result then shows WER (English) or CER (Mandarin). Without it there is no score. |
| Clear result / Discard recording | Clear removes the results; Discard drops the audio from memory. |

Each result shows: transcript, audio duration (from samples), model load time (separately),
transcription time, real-time factor (transcription ÷ audio), threads, acceleration (Metal or CPU
as reported by the loaded context), requested and reported language, and the score.

## Base vs. Small comparison procedure
1. Open the Voice Lab. In the Load card, release any loaded model.
2. In Microphone test, choose the language. Paste the script text into **Reference text**.
3. Press **Start recording**, read the script once at a natural pace, press **Stop recording**.
   Check the recording summary: format `16,000 Hz · mono · 16-bit PCM`, duration close to the
   wall clock, peak level roughly −25 to −3 dBFS, no "No speech detected" warning.
4. Press **Compare Base and Small**. Wait for both results.
5. Note the numbers in the table below. Run the same comparison a second time with the same
   recording (the first load after an app start can be slower: file cache).
6. Repeat for every script in both languages. Then switch the phone to Airplane Mode and repeat
   one English and one Mandarin script to confirm offline operation.

Template:

| Lang | Script | Audio (ms) | Model | Load (ms) | Transcribe (ms) | RTF | WER/CER | Accel | Notes |
|---|---|---|---|---|---|---|---|---|---|
| en | E1 | | Base | | | | | | |
| en | E1 | | Small | | | | | | |

The comparison always runs Base first, then Small. Do not choose the default model from one
recording; look at both languages, several scripts and both runs.

## Test scripts

Write the reference exactly as printed (the scorer ignores case, punctuation and spacing).
Numbers are compared as written: if Whisper writes `4:30` and the reference says "four thirty",
that counts as errors — note it rather than "fixing" the reference afterwards.

### English
- **E1 (short, ~4 s):** Last night I dreamed I was walking through a quiet garden.
- **E2 (descriptive, ~12 s):** In the dream the garden had no walls. Moths circled a paper
  lantern, a tall white flower opened slowly, and someone far away kept calling my name.
- **E3 (numbers and names, ~10 s):** I woke up at 4:30 on Tuesday, December 3rd, and wrote down
  three things: a blue door, my friend Maya, and a train to Lisbon.
- **E4 (long, ~45–55 s):** Read E2, then continue: I followed the voice past a greenhouse full of
  ferns. The glass was fogged, and inside there was a table set for dinner, but every plate held
  a different seed. When I picked one up it began to glow, and the whole greenhouse filled with
  green light. I remember feeling calm, not afraid, as if I had been there many times before.
  Then the light faded and I woke up.
- **E5 (quiet voice):** E1 spoken softly from ~1 m away.

### Mandarin (Simplified)
- **Z1（短句，约 4 秒）：** 昨天晚上我梦见自己走进了一座安静的花园。
- **Z2（描述，约 12 秒）：** 梦里的花园没有围墙，飞蛾围着一盏纸灯笼打转，一朵白色的花慢慢开放，远处好像有人一直在叫我的名字。
- **Z3（数字和名字，约 10 秒）：** 我在早上四点半醒来，那天是十二月三日星期二，我写下了三件事：一扇蓝色的门、我的朋友小林，还有一列开往杭州的火车。
- **Z4（长段，约 45–55 秒）：** 先读 Z2，再接着读：我顺着声音走过一间长满蕨类植物的温室。玻璃上全是雾气，里面摆着一张晚餐的桌子，可是每个盘子里都放着一颗不同的种子。我拿起一颗，它就开始发光，整个温室都被绿色的光照亮了。我记得自己很平静，一点也不害怕，好像以前来过很多次。后来光慢慢暗下去，我就醒了。
- **Z5（中英混合）：** 我梦见自己用 iPhone 拍了一只会发光的蝴蝶。

Mandarin notes: Whisper may answer in Traditional characters (夢 instead of 梦) or write numbers
as digits (4点半). CER does not convert scripts or numbers, so these count as errors; the result
shows a hint when the scripts differ. Record what happened instead of editing the reference.

## Device acceptance checklist (Milestone 2)

Status: not yet run on the iPhone.

Recording and permission
1. First **Start recording** shows the iOS microphone prompt with the Dream Oasis text; the prompt
   never appears just by opening the Voice Lab.
2. Deny → clear "not allowed" error with the Settings hint; Microphone row says Not allowed. Allow
   it in Settings › Dream Oasis › Microphone, return: the row updates and recording works.
3. While recording, the timer advances, the meter moves with your voice and drops when silent,
   and the orange microphone indicator is visible in the status bar.
4. Stop → summary shows 16,000 Hz mono 16-bit, duration within ~0.2 s of the wall clock.
5. Recording under 0.5 s → "too short to transcribe".
6. Silent recording (quiet room, say nothing for 5 s) → "No speech detected" warning (a noisy room may read above the threshold; note the peak level).
7. A 60 s+ recording stops automatically at 1:00.0 ("Stopped automatically at the 60 s limit").
8. Cancel while recording → "Cancelled · audio discarded", microphone indicator disappears.
9. Ten quick Start/Stop or Start/Cancel cycles: no stuck state, no error, indicator always clears.

Interruptions and lifecycle
10. Home-swipe to the background while recording → recording stops ("left the foreground") and
    the microphone indicator disappears; return to the app and the audio is kept.
11. Trigger Siri (or receive a call) while recording → recording ends as "stopped unexpectedly"
    within ~2 s; no crash; next recording works.
12. Leave the Voice Lab (back) while recording, and again while transcribing → microphone
    indicator clears; returning shows a fresh card and **Temporary WAV files: 0**.
13. Play music in another app, record in the Voice Lab, stop → the other app's audio can resume;
    later app sounds still respect the silent switch.

Transcription and comparison
14. Transcribe with Base (English E1, then Mandarin Z1): transcript appears, load and
    transcription times shown separately, RTF and threads = 2, acceleration row shows Metal or the
    CPU reason.
15. Compare Base and Small: both results appear; Base loads/transcribes first; the Load card shows
    no model loaded afterwards (both released).
16. With reference text: WER/CER shows with sub/del/ins counts; without it: "not scored".
17. Stop transcription / Stop comparison mid-run → stopped result, no crash, temp files back to 0.
18. Temporary WAV files reads 0 after every transcription, comparison, failure and stop.
19. Airplane Mode: recording, transcription and comparison all work.
20. Delete Small in the Model card, then Compare → Small fails with a clear "not on this iPhone"
    error while Base still completes.

Regression
21. Quick Record, Detailed Record (incl. draft recovery), Edit, Delete, card reveal and Collection
    behave exactly as before; nothing in them asks for the microphone.

## Known behaviour and limitations
- **Status:** physical iPhone testing of Milestone 2 is still pending, and the default production
  model has not been chosen; it is decided after these results are reviewed.
- **Silence threshold:** peak below −45 dBFS → "No speech detected". The meter is diagnostic
  (−60…0 dBFS), not calibrated.
- **Comparison order is fixed:** Base, then Small. Run each comparison twice; the first load
  after an app start may be slower.
- **Audio session:** while recording, iOS is in `.record` / `.measurement` mode. Afterwards the
  session is deactivated (other apps may resume) and returned to the iOS default
  (`.soloAmbient`), so app sounds respect the silent switch again. Permission failures never
  touch the session.
- **Interruptions** are detected as missing audio (1.5 s), not from an iOS event.
- **Scoring:** case, punctuation and spacing ignored; numbers compared as written; Simplified vs.
  Traditional not converted; one reference per recording.

## Privacy
- Audio is captured only while the Microphone test is recording; PCM stays in memory; WAV files
  exist only in `Library/Caches/voice-recordings` during a transcription and are deleted after.
- Nothing is uploaded; transcripts are shown on screen only and never logged.
