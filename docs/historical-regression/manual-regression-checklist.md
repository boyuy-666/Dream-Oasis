# Manual regression checklist (Phase 3.0.4.8)

Consolidated manual and end-to-end scenarios for Dream Oasis. It is built from the 16 archived
Playwright scripts (`playwright/`, reviewed in `migration-plan.md` section 7), the approved
product rules and the established device acceptance documents. Nothing here is automated, and
no E2E framework is installed.

**Scheduling decision (owner, December 2026):** the consolidated macOS build and iPhone
validation will be performed later, starting with Phase 3.0.8 where applicable. Every scenario
below is therefore **NOT RUN** (current functionality) or **DEFERRED** (needs a future phase).
None has been executed for this audit, and no native build or device test is reported as
passed. Phase 3.0.4 is the historical automated-test migration milestone, not native application
acceptance.

**Results recorded in Phase 3.0.8.3 (December 15, 2026, owner-reported):** 19 of the 20 current
scenarios PASS and MR-22 is NOT RUN (an accepted exception, carried forward to Phase 3.3); MR-06
and MR-07 stay BLOCKED and MR-30…38 stay DEFERRED.
Device: iPhone 17 Pro Max. The guide specified the development build compiled locally with Xcode
27.2; the build configuration was not recorded per scenario. Details, evidence limits and the
Release build smoke test: `docs/validation/phase-3.0.8-validation.md`. The scenarios,
expectations and limitations below are unchanged; only the status lines were updated.

## How to use it

- **Platform:** *iPhone (dev build)* means the development build compiled on the Mac
  (`npx expo run:ios --device`), with JavaScript from Metro. Run every scenario in English, and
  in Simplified Chinese where the *Languages* field says so (Profile › Settings › Language).
- **Status values:**
  - **NOT RUN** — current functionality, not yet executed.
  - **DEFERRED (phase)** — needs a future approved change; run it when that phase is
    implemented.
  - **BLOCKED (reason)** — cannot be executed on a device without extra tooling.

  Replace NOT RUN with **PASS** or **FAIL**, plus the date, build and device, only with real
  evidence.
- **Test data:** use fictional dreams only. Where a scenario needs dreams, create them in the
  app first. On a fresh install, samples are still seeded today; that is Phase 3.2 work.
- **Automated counterparts:** listed per scenario. They prove the domain logic only, never the
  UI, native storage or the device.

## Not revived from the archive

These expectations come from the November 2026 UI and are superseded. Do not test for them:

- From `moods-e2e.js`:
  - Peaceful selected by default (R2, R20). Today no feeling is preselected (`DEFAULT_MOODS = []`).
  - Eerie among the five visible moods (R3). It is now under More.
  - "The last feeling cannot be removed" (R5). The form may now be empty; saving requires one
    feeling.
- English label selectors such as `'Peaceful (primary)'`, `'Keep at least one feeling.'` and
  `'No changes yet.'`. Expected text now comes from the localized catalogues.
- Sample-dream reseeding expectations in `cal-e2e.js` and `delete-e2e.js`. They are re-specified
  for Phase 3.2 below.
- The screenshot and debug scripts (`moods-shot`, `picker-shot`, `shoot`, `native`, `native2`,
  `dbg*`). These are visual references, not scenarios.

## Current functionality

### Record and drafts

**MR-01 Yesterday default and no future dates**
- Area: Record, date picker
- Source: `cal-e2e.js` (record date picker); HR-DRAFT-01, HR-DATES-12, HR-DRAFT-32
- Preconditions: none
- Actions:
  1. Open Record.
  2. Open the date picker.
  3. Try to pick tomorrow.
  4. Pick today, then an earlier date.
- Expected: the date chip starts at "Yesterday · …". Future dates cannot be confirmed, while
  today and earlier dates can. The chosen date is saved with the dream.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Limitations: none

**MR-02 Quick and Detailed views keep every field**
- Area: Record
- Source: `draft-e2e.js` (A, J), `refine-e2e.js`; HR-DRAFT-18, 27
- Preconditions: none
- Actions:
  1. In Detailed, enter people, a place, tags, vividness and lucid.
  2. Switch to Quick and type text.
  3. Switch back to Detailed.
  4. Save from Quick.
- Expected: no value is lost when switching views. The saved dream keeps the detailed values
  even though it was saved from Quick.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-03 Unconfirmed People and Tags are committed on save**
- Area: Record, Edit
- Source: `drafts-e2e.js`; HR-DRAFT-26
- Preconditions: none
- Actions:
  1. Type "Ann, bob" in People without confirming.
  2. Type "garden" in Tags without confirming.
  3. Save.
- Expected: the dream shows Ann and bob, and the tag "Garden" with the suggested spelling.
  Case-insensitive duplicates are not added twice. The same applies on Edit Dream.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-04 Draft auto-save and recovery after force-quit**
- Area: Record, drafts
- Source: `draft-e2e.js` (A1–A7, B1–B17); draft store tests DS1–DS5
- Preconditions: none
- Actions:
  1. Type a dream with title, feelings and details.
  2. Wait a moment, then force-quit the app.
  3. Relaunch and open Record.
- Expected: the recovery dialog offers the draft, with its title or excerpt, mode and time.
  Restoring brings back every field. A blank form (view switch only, or whitespace) creates no
  draft.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-05 Discarding a draft**
- Area: Record, drafts
- Source: `draft-e2e.js` (D1–D6)
- Preconditions: a recoverable draft exists
- Actions:
  1. Choose Discard in the recovery dialog, or leave Record and discard.
  2. Relaunch.
- Expected: the draft is gone and does not come back after relaunch.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-06 Recovery of a draft that was already saved as a dream**
- Area: drafts, reconciliation
- Source: `draft-e2e.js` (G1–G4); HR-DRAFT-49…51
- Preconditions: requires interrupting the app between saving the dream and clearing the draft
- Actions:
  1. Save a dream.
  2. Force-quit at that moment.
  3. Relaunch.
- Expected: no duplicate dream, and the stale draft is cleared or recognised. The card and
  rarity are unchanged.
- Platform: iPhone (dev build)
- Phase: current
- Status: BLOCKED (timing cannot be forced reliably by hand)
- Limitations: covered at domain level by DS13. The real-app reconciliation workflow is a
  Phase 3.1 requirement.

**MR-07 An unreadable draft is set aside, not lost**
- Area: drafts
- Source: `draft-e2e.js` (H1); HR-DRAFT-42…44
- Preconditions: requires writing a corrupt value to `dream-oasis:new-dream-draft:v1`
- Actions:
  1. Corrupt the stored draft.
  2. Open Record.
- Expected: no crash and no restore of garbage. The raw text is copied to
  `dream-oasis:new-dream-draft:unreadable`.
- Platform: iPhone (dev build)
- Phase: current, with a recovery UI in Phase 3.1
- Status: BLOCKED (needs a development-only way to seed corrupt storage)
- Limitations: single backup key (Phase 3.1).

**MR-08 Saving needs at least one feeling and three characters**
- Area: Record
- Source: `refine-e2e.js`; HR-DRAFT-30, HR-MOODS-20
- Preconditions: none
- Actions:
  1. Try to save with text and no feeling.
  2. Try to save with one feeling and two characters.
- Expected: a localized message asks for a feeling, and the short text is refused. Nothing is
  saved, and no card is created.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

### Feelings

**MR-09 Three-feeling limit**
- Area: mood selector
- Source: `refine-e2e.js`, `moods-e2e.js` (R9); HR-MOODS-12
- Preconditions: none
- Actions:
  1. Select three feelings.
  2. Tap a fourth.
- Expected: the fourth is refused with a short notice, and no selected feeling is replaced.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-10 More expansion and ordering**
- Area: mood selector
- Source: `refine-e2e.js`, `moods-e2e.js` (R4, R10); HR-MOODS-01…03, 10, 13
- Preconditions: none
- Actions:
  1. Open More.
  2. Select a More feeling.
  3. Collapse More.
  4. Remove the primary feeling.
- Expected:
  - Five feelings are visible and thirteen are under More, with Eerie first.
  - A hidden selection is still listed in the summary.
  - Removing the primary promotes the next feeling.
  - Order follows selection.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

### Edit

**MR-11 Edit persists and keeps the card's artwork**
- Area: Edit Dream
- Source: `edit-e2e.js`; HR-EDIT-01…20
- Preconditions: a saved dream
- Actions:
  1. Edit the text, title, feelings and details.
  2. Save and reopen the card.
  3. Relaunch.
- Expected:
  - Changes persist after relaunch.
  - The card artwork, rarity, card number and element are unchanged.
  - Clearing the title shows the card title.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-12 Edit date with the Unsaved Changes guard**
- Area: Edit Dream
- Source: `cal-e2e.js`, `dialog-e2e.js`; HR-DEDIT-02, 05…09
- Preconditions: a saved dream
- Actions:
  1. Change only the date.
  2. Try to leave.
  3. Choose Keep editing, then Discard, then Save.
- Expected: the guard appears. Keep editing stays; Discard leaves the old date; Save stores the
  new date. Future dates cannot be chosen.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-13 Unsaved Changes dialog paths**
- Area: Edit Dream
- Source: `dialog-e2e.js`
- Preconditions: a saved dream
- Actions:
  1. Make a change.
  2. Leave via back or swipe.
  3. Try each dialog option.
  4. Try saving with no feeling.
- Expected: each option behaves as labelled. Invalid edits show a localized validation message
  and do not save.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

### Delete

**MR-14 Delete confirmation and dismissal**
- Area: card detail
- Source: `delete-e2e.js`; HR-DEL-01…08
- Preconditions: several saved dreams
- Actions:
  1. Open Delete.
  2. Dismiss with Keep, a tap outside, and back.
  3. Delete one dream.
- Expected: dismissing deletes nothing. Delete removes exactly that dream; other cards keep
  their artwork and rarity, and the filters update.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Limitations: card numbers follow recording order and may renumber (current behaviour).

**MR-15 A deleted dream stays deleted after relaunch**
- Area: storage
- Source: `delete-e2e.js`
- Preconditions: several saved dreams
- Actions:
  1. Delete a dream.
  2. Force-quit and relaunch.
- Expected: the dream does not return.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Limitations: the formal storage-integration test is Phase 3.1.

**MR-16 Deleting the last dream leaves an empty collection after relaunch**
- Area: storage
- Source: `delete-e2e.js`; HR-DEL-09, HR-DEL-10a
- Preconditions: exactly one saved dream
- Actions:
  1. Delete it.
  2. Relaunch.
- Expected: the empty Garden and Collection states appear, and no samples come back.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Result note (3.0.8.3): how the "exactly one saved dream" precondition was set up was not recorded.
- Limitations: automated storage proof is Phase 3.1 (HR-DEL-10a).

### Calendar and dates

**MR-17 Calendar navigation, counts and leap day**
- Area: Dream Calendar
- Source: `cal-e2e.js`; HR-DATES-19…29
- Preconditions: dreams on several dates, including two on one date
- Actions:
  1. Open Calendar from Collection.
  2. Move across a year boundary.
  3. Go to February 2028.
  4. Open a day with two dreams, then an empty day.
- Expected:
  - The grid is Monday-first with the right number of rows, and Feb 29 appears in 2028.
  - Day counts are correct, newest first.
  - The empty day shows the empty state.
- Platform: iPhone (dev build)
- Languages: English, Chinese
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-18 Crossing midnight**
- Area: dates
- Source: `cal-e2e.js` (midnight crossing); HR-DATES-08, 09
- Preconditions: requires changing the device clock or waiting for midnight
- Actions:
  1. Open Record before midnight and keep it open past midnight.
  2. Check the default date.
- Expected: the untouched default date follows the new "yesterday". A chosen date is kept.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Result note (3.0.8.3): the method used to cross midnight (real midnight or a device clock change) was not recorded.
- Limitations: needs device clock control.

### Language and typography

**MR-19 Language switch is immediate and keeps state**
- Area: localization
- Source: `docs/voice-recording-testing.md`, "Milestone 3.2 checklist"
- Preconditions: a draft in progress
- Actions:
  1. Switch between English and Simplified Chinese in Profile › Settings › Language.
- Expected:
  - All UI text follows immediately, with no restart.
  - The form, draft and navigation are kept.
  - User content is shown as written.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)
- Limitations: re-run the referenced checklist; its last full pass was 71/71 on Dec 2, 2026,
  before Phase 3.

**MR-20 Chinese typography and date formats smoke test**
- Area: localization
- Source: `docs/voice-recording-testing.md`, "Milestone 3.2.1 visual retest"; DEVELOPMENT_PLAN
  final typography QA (8/8)
- Preconditions: Chinese UI
- Actions:
  1. Visit Garden, Record, Collection, card detail and Calendar.
- Expected: PingFang SC typography as approved, and Chinese dates (e.g. 2026年12月1日). No
  truncation regressions.
- Platform: iPhone (dev build)
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

### Voice

**MR-21 Voice recording and transcription smoke test**
- Area: voice
- Source: `docs/voice-recording-testing.md`, "Phase 1 regression", "Flow" and "Checklist"
- Preconditions: Whisper model downloaded
- Actions:
  1. Speak, then record English and Mandarin.
  2. Review the transcript and choose Add to dream.
- Expected: transcribed after recording, with Mandarin shown in Simplified characters. Add to
  dream appends a paragraph and changes nothing else.
- Platform: iPhone (dev build)
- Languages: English, Chinese UI
- Phase: current
- Status: PASS (Phase 3.0.8.3, December 15, 2026; iPhone 17 Pro Max; owner-reported; evidence: `docs/validation/phase-3.0.8-validation.md` section 6.9)

**MR-22 Fresh-device model download, cancel and retry**
- Area: voice
- Source: CLAUDE.md status ("not yet retested after the Voice Lab removal"); DEVELOPMENT_PLAN
- Preconditions: no model on the device
- Actions:
  1. Speak.
  2. Confirm the download, cancel it, then retry to completion.
- Expected: verified download (about 190 MB), clean cancel and a successful retry. Manual
  recording keeps working without the model.
- Platform: iPhone (dev build)
- Phase: current, with model settings in Phase 3.3
- Status: NOT RUN (Phase 3.0.8.3, December 15, 2026: not executed; the reason was not recorded.
  Accepted by the owner as a validation exception for closing Phase 3.0.8, not a pass. Carried
  forward to Phase 3.3, when safe model deletion and re-download exist)

## Future requirements (run when the phase is implemented)

**MR-30 Storage read or parse failure blocks the app safely**
- Area: storage safety
- Source: Phase 3.1 decision 4; HR-DEL-10a
- Preconditions: unreadable `dream-oasis:dreams:v1`
- Actions:
  1. Launch.
  2. Choose Retry after fixing the storage.
- Expected:
  - A localized error with Retry.
  - No samples or empty list substituted.
  - No mutation possible.
  - Stored data is unchanged, and Retry recovers.
- Platform: iPhone (dev build)
- Phase: 3.1
- Status: DEFERRED (3.1)

**MR-31 Draft loading failure and Retry; unreadable draft preserved**
- Area: drafts
- Source: Phase 3.1 follow-ups
- Preconditions: an unreadable draft, or a failing read
- Actions:
  1. Open Record.
- Expected: draft data is never lost silently, and a Retry is offered. Backups are not
  overwritten (single backup key resolved).
- Platform: iPhone (dev build)
- Phase: 3.1
- Status: DEFERRED (3.1)

**MR-32 Edit keeps artwork when the stored motif is invalid**
- Area: Edit
- Source: 3.0.4.4 discovered defect
- Preconditions: a record with an invalid `motif` value
- Actions:
  1. Edit its text.
- Expected: the displayed artwork stays the same as before the edit.
- Platform: iPhone (dev build)
- Phase: 3.1
- Status: DEFERRED (3.1)

**MR-33 Records with no valid date (Unknown Date)**
- Area: dates
- Source: Phase 3.1 decision 2
- Preconditions: a record with invalid `dreamDate` and `createdAt`
- Actions:
  1. View it.
  2. Correct its date.
- Expected:
  - Shown as Unknown Date, never today.
  - Excluded from date statistics.
  - Correctable without changing its id, card or content.
- Platform: iPhone (dev build)
- Phase: 3.1
- Status: DEFERRED (3.1)

**MR-34 New installation starts empty**
- Area: samples
- Source: Phase 3.2 decision 5; HR-DEL-10b
- Preconditions: fresh install
- Actions:
  1. Launch.
- Expected: empty Garden and Collection, with no sample dreams.
- Platform: iPhone (dev build)
- Phase: 3.2
- Status: DEFERRED (3.2)

**MR-35 Existing saved samples are preserved after updating**
- Area: samples
- Source: Phase 3.2 decision 5; HR-DEL-10b
- Preconditions: an install that has saved samples
- Actions:
  1. Install the Phase 3.2 build over it.
- Expected: the samples are unchanged (ids, cards, dates, rarity). Nothing is deleted,
  regenerated or relabelled.
- Platform: iPhone (dev build)
- Phase: 3.2
- Status: DEFERRED (3.2)

**MR-36 Sample text over existing text asks first**
- Area: Record
- Source: Phase 3.2 (separately approved confirmation behaviour)
- Preconditions: Record with non-empty text
- Actions:
  1. Tap "use sample".
- Expected: a confirmation appears before replacing the text, as approved for Phase 3.2.
- Platform: iPhone (dev build)
- Phase: 3.2
- Status: DEFERRED (3.2)

**MR-37 Voice model settings**
- Area: voice
- Source: Phase 3.3 plan
- Preconditions: none
- Actions:
  1. Open the model settings.
  2. Download, delete and re-download.
- Expected: as specified when Phase 3.3 is approved.
- Platform: iPhone (dev build)
- Phase: 3.3
- Status: DEFERRED (3.3)

**MR-38 Night Streak and Last 7 Days by effective date**
- Area: statistics
- Source: Phase 3.4 decision 1
- Preconditions: dreams with chosen dates differing from their save dates; two dreams on one
  date
- Actions:
  1. Open Garden and Profile statistics.
- Expected:
  - The streak uses effective dates; same-day dreams count once, and a streak may end yesterday.
  - Last 7 Days is today plus six local days.
  - The dream count counts records, and the indicators count distinct dates.
  - The "Last 7 Days" wording is consistent in English and Chinese.
- Platform: iPhone (dev build)
- Phase: 3.4
- Status: DEFERRED (3.4)

## Summary

As written in Phase 3.0.4.8, before any device run:

| Group | Scenarios | NOT RUN | BLOCKED | DEFERRED |
|---|---:|---:|---:|---:|
| Current functionality (MR-01…MR-22) | 22 | 20 | 2 (MR-06, MR-07) | 0 |
| Future requirements (MR-30…MR-38) | 9 | 0 | 0 | 9 (3.1: 4 · 3.2: 3 · 3.3: 1 · 3.4: 1) |
| **Total** | **31** | **20** | **2** | **9** |

After Phase 3.0.8.3 (December 15, 2026, owner-reported):

| Group | Scenarios | PASS | FAIL | NOT RUN | BLOCKED | DEFERRED |
|---|---:|---:|---:|---:|---:|---:|
| Current functionality (MR-01…MR-22) | 22 | 19 | 0 | 1 (MR-22) | 2 (MR-06, MR-07) | 0 |
| Future requirements (MR-30…MR-38) | 9 | 0 | 0 | 0 | 0 | 9 (3.1: 4 · 3.2: 3 · 3.3: 1 · 3.4: 1) |
| **Total** | **31** | **19** | **0** | **1** | **2** | **9** |

These manual scenarios are separate from the 189 historical checks and from the 461 automated
tests (486 since Phase 3.0.6). The counts are not interchangeable.
