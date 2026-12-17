import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import { yesterdayKey } from '@/utils/dreamDates';
import {
  blankFields, DraftFields, DreamDraft, fieldsKey, isMeaningful, newDraftId, pickFields, RecordMode, toDraft,
} from '@/utils/dreamDraft';
import { DraftUnavailableReason, resolveDraftSlot } from '@/utils/draftRecovery';
import { createDraftStore, RemoveResult, SaveResult } from '@/utils/draftStore';

/** One app-wide, ordered draft store: its write order survives screen remounts. */
export const draftStore = createDraftStore(AsyncStorage);
export const DRAFT_DEBOUNCE_MS = 1000;

/**
 * - `checking`: looking for a stored draft; no editable form is shown, so nothing can overwrite it.
 * - `recovery`: a stored draft was found and the user is deciding what to do with it.
 * - `editing`: the form is live and auto-saves.
 * - `unavailable`: the stored draft could not be resolved safely (`problem` says why); no form is
 *   shown and nothing is written. Retry, or the next visit, checks storage again.
 * - `away`: Record was left (draft kept or discarded); the next visit checks storage again.
 */
export type DraftGate = 'checking' | 'recovery' | 'editing' | 'unavailable' | 'away';
export type DraftStatus = 'hidden' | 'saving' | 'saved' | 'error';

interface Options {
  /** View for a fresh blank form (a restored draft keeps its own). */
  preferredMode: RecordMode;
  /** True if a dream from this draft is already stored (interrupted cleanup). May throw if unknown. */
  isDraftCommitted: (draftId: string) => boolean;
  /** While the permanent dream is being saved, auto-save stands still. */
  paused: boolean;
}

/**
 * Auto-save and recovery for the single unfinished new dream. The draft is local only; it never
 * becomes a Dream, card or rarity roll. All writes go through `draftStore`, which keeps them in
 * order and drops writes that were overtaken by a newer write, a discard or a finished save.
 */
export function useDreamDraft({ preferredMode, isDraftCommitted, paused }: Options) {
  const [form, setForm] = useState<DraftFields>(() => blankFields(preferredMode));
  const [draftId, setDraftId] = useState(() => newDraftId());
  const [gate, setGate] = useState<DraftGate>('checking');
  const [found, setFound] = useState<DreamDraft | null>(null);
  /** fieldsKey of the form as last confirmed by storage. */
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  /** Why the slot could not be resolved (kept while a Retry runs, so the error screen stays). */
  const [problem, setProblem] = useState<DraftUnavailableReason | null>(null);
  /** Time reference for render-time checks (kept in state so rendering stays pure). */
  const [clock, setClock] = useState(() => new Date());

  // Latest values for timers, AppState and async callbacks (updated after every render).
  const live = useRef({ form, draftId, gate, paused, savedKey, preferredMode, isDraftCommitted });
  useEffect(() => {
    live.current = { form, draftId, gate, paused, savedKey, preferredMode, isDraftCommitted };
  });

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const token = useRef(0); // only the newest write may update the status
  const issued = useRef(false); // a write was requested for the current draftId (it may be stored)
  const retired = useRef(new Set<string>()); // discarded / committed drafts are never written again
  const mounted = useRef(true);
  /** The slot check in flight (its generation), if any. */
  const checking = useRef<number | null>(null);
  const failed = useRef(false);
  /** Bumped whenever the form is replaced or Record is left: an older slot check is then ignored. */
  const generation = useRef(0);
  /** A permanent save owns the draft (set synchronously): no timer, background or unmount write. */
  const saving = useRef(false);

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const write = useCallback(async (fields: DraftFields, id: string): Promise<SaveResult> => {
    if (retired.current.has(id) || saving.current) return 'cancelled';
    const key = fieldsKey(fields);
    const my = ++token.current;
    issued.current = true;
    try {
      const result = await draftStore.save(toDraft(fields, id));
      if (result === 'saved' && mounted.current && my === token.current) {
        failed.current = false;
        setSavedKey(key);
        setWriteFailed(false);
      }
      if (result === 'conflict' && mounted.current && my === token.current) {
        // The slot holds a different or unreadable draft: it is never overwritten; show the error.
        failed.current = true;
        setWriteFailed(true);
      }
      return result;
    } catch (e) {
      if (mounted.current && my === token.current) {
        if (!failed.current) AccessibilityInfo.announceForAccessibility("Couldn't save draft");
        failed.current = true;
        setWriteFailed(true);
      }
      throw e;
    }
  }, []);

  // Debounced auto-save: about a second after the last meaningful change.
  useEffect(() => {
    if (gate !== 'editing' || paused) { clearTimer(); return; }
    if (!isMeaningful(form)) {
      clearTimer();
      if (issued.current) {
        // Cleared back to a blank form: remove its stored draft; queued writes are cancelled.
        issued.current = false;
        token.current += 1;
        draftStore.removeIfOwned(draftId).catch(() => { issued.current = true; });
      }
      return;
    }
    if (fieldsKey(form) === savedKey) return;
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      const cur = live.current;
      if (cur.gate !== 'editing' || cur.paused || saving.current || !isMeaningful(cur.form)) return;
      write(cur.form, cur.draftId).catch(() => {});
    }, DRAFT_DEBOUNCE_MS);
  }, [form, gate, paused, draftId, savedKey, write, clearTimer]);

  /** Writes the latest form now. Resolves once storage accepted it (or there is nothing to keep). */
  const flush = useCallback(async () => {
    clearTimer();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const cur = live.current;
      if (cur.gate !== 'editing' || !isMeaningful(cur.form)) return;
      const result = await write(cur.form, cur.draftId);
      if (result === 'saved') return;
      if (result === 'cancelled') throw new Error('This draft was already discarded or saved');
      if (result === 'conflict') throw new Error('Another draft is stored');
      // superseded: a newer write was requested meanwhile; write the latest form again
    }
    throw new Error('Draft could not be saved');
  }, [clearTimer, write]);

  // Best-effort immediate write when the app goes to the background (not guaranteed if the OS
  // terminates the app before AsyncStorage finishes).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'inactive' && next !== 'background') return;
      const cur = live.current;
      if (cur.paused || saving.current || (timer.current === null && fieldsKey(cur.form) === cur.savedKey)) return;
      flush().catch(() => {});
    });
    return () => sub.remove();
  }, [flush]);

  useEffect(() => {
    mounted.current = true;
    const retiredIds = retired.current;
    return () => {
      mounted.current = false;
      clearTimer();
      const cur = live.current;
      // Unmounting with unsaved words: one last best-effort write (no state updates after this).
      if (cur.gate === 'editing' && !cur.paused && !saving.current && isMeaningful(cur.form)
        && fieldsKey(cur.form) !== cur.savedKey && !retiredIds.has(cur.draftId)) {
        draftStore.save(toDraft(cur.form, cur.draftId)).catch(() => {});
      }
    };
  }, [clearTimer]);

  const resetTo = useCallback((nextGate: DraftGate) => {
    clearTimer();
    generation.current += 1;
    token.current += 1;
    issued.current = false;
    failed.current = false;
    saving.current = false;
    const now = new Date();
    setForm(blankFields(live.current.preferredMode, now));
    setDraftId(newDraftId(now));
    setSavedKey(null);
    setWriteFailed(false);
    setFound(null);
    setProblem(null);
    setClock(now);
    setGate(nextGate);
  }, [clearTimer]);

  /** Fresh blank form (yesterday's date, no moods), ready to edit. */
  const startBlank = useCallback(() => resetTo('editing'), [resetTo]);
  /** Record was left: clear the in-memory form; the next visit checks storage again. */
  const leave = useCallback(() => resetTo('away'), [resetTo]);

  /**
   * Resolves the draft slot (resolveDraftSlot) before any form is shown: a readable draft is
   * offered, a free slot starts a blank form, anything unresolved shows the draft error state
   * (never a writable form). One check at a time; a result is ignored if Record was left or the
   * form replaced meanwhile.
   */
  const resolve = useCallback(async () => {
    // A check still in flight for the current form state is shared; one overtaken by leaving or
    // replacing the form never blocks a new one (the store runs both in order, so they cannot race).
    if (checking.current !== null && checking.current === generation.current) return;
    const attempt = ++generation.current;
    checking.current = attempt;
    clearTimer();
    setFound(null);
    setGate('checking');
    try {
      const slot = await resolveDraftSlot(draftStore, (id) => live.current.isDraftCommitted(id));
      if (!mounted.current || attempt !== generation.current) return;
      if (slot.kind === 'found') {
        setProblem(null);
        setFound(slot.draft);
        setGate('recovery');
      } else if (slot.kind === 'empty') {
        startBlank();
      } else {
        setProblem(slot.reason);
        setGate('unavailable');
      }
    } finally {
      if (checking.current === attempt) checking.current = null;
    }
  }, [clearTimer, startBlank]);

  const check = useCallback(async () => {
    const g = live.current.gate;
    if (g === 'editing' || g === 'recovery') return;
    await resolve();
  }, [resolve]);

  /** Call whenever Record gains focus. */
  const onFocus = useCallback(() => {
    const cur = live.current;
    if (cur.gate === 'editing') {
      // An untouched blank form left open overnight follows the new "yesterday".
      const now = new Date();
      if (!isMeaningful(cur.form, now) && !cur.form.dateTouched && cur.form.dreamDate !== yesterdayKey(now)) {
        setClock(now);
        setForm((f) => ({ ...f, dreamDate: yesterdayKey(now) }));
      }
      return;
    }
    check().catch(() => {});
  }, [check]);

  /** Restores every field of the found draft exactly (no rewrite, no card, no rarity). */
  const continueDraft = useCallback(() => {
    if (!found) return;
    const fields = pickFields(found);
    clearTimer();
    token.current += 1;
    issued.current = true; // this form's draft is the stored one
    setForm(fields);
    setDraftId(found.draftId);
    setSavedKey(fieldsKey(fields));
    setWriteFailed(false);
    setClock(new Date());
    setFound(null);
    setGate('editing');
  }, [found, clearTimer]);

  /** Not Now: keep the stored draft for the next visit. */
  const notNow = useCallback(() => { setFound(null); setGate('away'); }, []);

  /**
   * Removes the found draft, then starts a blank form. Rejects (draft kept, dialog stays) if
   * storage fails. `kept` (the slot no longer holds this draft) is never reported as removed:
   * the slot is checked again and whatever it holds now is shown.
   */
  const discardFound = useCallback(async (): Promise<RemoveResult> => {
    if (!found) return 'kept';
    const result = await draftStore.removeIfOwned(found.draftId);
    if (result === 'removed') {
      retired.current.add(found.draftId);
      startBlank();
    } else {
      await resolve();
    }
    return result;
  }, [found, startBlank, resolve]);

  /**
   * Discards the form being edited: cancels pending writes and removes its stored draft.
   * - rejects: nothing removed; the form stays editable (and auto-saved) for another try;
   * - `removed`: Record is left;
   * - `kept`: the slot holds a different or unreadable draft (this form's own draft is not stored).
   *   The form is cleared as asked, but the slot is checked again and its content shown, never
   *   reported as removed and never replaced by a blank writable form.
   */
  const discardCurrent = useCallback(async (): Promise<RemoveResult> => {
    clearTimer();
    const id = live.current.draftId;
    retired.current.add(id); // no write for this draft may start from now on
    let result: RemoveResult;
    try {
      result = await draftStore.removeIfOwned(id);
    } catch (e) {
      retired.current.delete(id); // still editable and auto-saved
      throw e;
    }
    if (result === 'removed') leave();
    else {
      resetTo('away');
      await resolve();
    }
    return result;
  }, [clearTimer, leave, resetTo, resolve]);

  /**
   * A permanent save takes over the draft (synchronously, before anything is awaited): pending
   * and background auto-saves stop. Returns false if a save is already running.
   */
  const beginSave = useCallback((): boolean => {
    if (saving.current) return false;
    saving.current = true;
    clearTimer();
    token.current += 1;
    issued.current = true; // the save writes this draft: clearing the form later must remove it
    return true;
  }, [clearTimer]);

  /** The permanent save did not happen: auto-save resumes for the same form and draftId. */
  const endSave = useCallback(() => { saving.current = false; }, []);

  /** The dream from this draft is stored: the form never writes this draft again. */
  const committed = useCallback((id: string) => {
    retired.current.add(id);
    issued.current = false;
  }, []);

  const meaningful = isMeaningful(form, clock);
  const key = fieldsKey(form);
  const status: DraftStatus = gate !== 'editing' || paused || !meaningful ? 'hidden'
    : writeFailed ? 'error'
      : key === savedKey ? 'saved' : 'saving';

  return {
    form, setForm, draftId, gate, found, status, meaningful, problem,
    onFocus, retry: resolve, continueDraft, notNow, discardFound, discardCurrent, flush, leave,
    beginSave, endSave, committed,
  };
}
