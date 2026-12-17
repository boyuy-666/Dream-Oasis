import { Dream, NewDreamInput } from '@/data/types';
import { buildDreamInput, commitPending, DraftFields, DreamDraft, isMeaningful, pickFields, toDraft } from '@/utils/dreamDraft';
import type { DraftStore, RemoveResult } from '@/utils/draftStore';

/**
 * Why Record cannot offer a form yet (the stored draft is left exactly as it is):
 * - `read`: the draft slot (or the saved dreams it is checked against) could not be read;
 * - `backup`: an unreadable draft could not be copied aside safely;
 * - `cleanup`: a draft that is no longer needed (already saved as a dream, or empty) could not be removed;
 * - `busy`: the slot kept changing while it was being checked.
 */
export type DraftUnavailableReason = 'read' | 'backup' | 'cleanup' | 'busy';

/**
 * What Record may show:
 * - `empty`: the slot is free (nothing stored, or an unreadable draft whose exact text is now
 *   preserved in `setAside`, which is not a restored dream); a new form may be edited and saved;
 * - `found`: a readable unfinished dream to offer for recovery;
 * - `unavailable`: no form may be shown; offer Retry and a way back.
 */
export type DraftSlot =
  | { kind: 'empty'; setAside: string[] }
  | { kind: 'found'; draft: DreamDraft }
  | { kind: 'unavailable'; reason: DraftUnavailableReason };

/** How many times the slot is inspected again after it changed (removal, backup, kept). */
const MAX_ROUNDS = 4;

/**
 * Decides what is in the single draft slot before Record shows a form, resolving only what is
 * safe to resolve: a stale draft already committed as a dream (retired, then removed only if it is
 * still that draft), an empty draft, or an unreadable draft (copied aside first). Never treats a
 * failed read as "no draft", never writes over a stored draft, and re-reads the slot after every
 * change instead of acting on what it saw earlier. `isDraftCommitted` may throw (saved dreams not
 * readable): the slot is then left alone.
 */
export async function resolveDraftSlot(
  store: DraftStore,
  isDraftCommitted: (draftId: string) => boolean,
  now: () => Date = () => new Date(),
): Promise<DraftSlot> {
  const setAside: string[] = [];
  const unavailable = (reason: DraftUnavailableReason): DraftSlot => ({ kind: 'unavailable', reason });
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    let stored;
    try {
      stored = await store.load();
    } catch {
      return unavailable('read');
    }
    if (stored.kind === 'none') return { kind: 'empty', setAside };

    if (stored.kind === 'invalid') {
      try {
        const backup = await store.backupInvalid(stored.raw);
        if (backup.kind === 'changed') continue; // look at what the slot holds now
        setAside.push(backup.key);
        return { kind: 'empty', setAside };
      } catch {
        return unavailable('backup');
      }
    }

    const { draft } = stored;
    let committed: boolean;
    try {
      committed = isDraftCommitted(draft.draftId);
    } catch {
      return unavailable('read');
    }
    if (!committed && isMeaningful(draft, now())) return { kind: 'found', draft };
    // Already a dream (never offered again) or holding nothing worth keeping: remove it, but only
    // if it is still this draft, then inspect the slot again.
    if (committed) store.retire(draft.draftId);
    try {
      await store.removeIfOwned(draft.draftId);
    } catch {
      return unavailable('cleanup');
    }
  }
  return unavailable('busy');
}

/** The exact form a Save acts on, captured once (pending People / Tags committed). */
export interface SaveSnapshot {
  readonly draftId: string;
  readonly fields: Readonly<DraftFields>;
  readonly draft: Readonly<DreamDraft>;
  readonly input: Readonly<NewDreamInput>;
}

/** Captures the final form for Save: later edits, renders or timers cannot change it. */
export function captureSaveSnapshot(form: DraftFields, draftId: string, now: Date = new Date()): SaveSnapshot {
  const fields = pickFields(commitPending(form));
  return Object.freeze({
    draftId,
    fields: Object.freeze(pickFields(fields)),
    draft: Object.freeze(toDraft(fields, draftId, now)),
    input: Object.freeze(buildDreamInput(fields, draftId)),
  });
}

/**
 * - `draft-not-saved`: the snapshot was not confirmed by draft storage; nothing permanent was written.
 * - `dream-not-saved`: the draft is stored, but the dream store refused or failed (`error`).
 * - `saved`: the dream is stored; `cleanup` says whether its draft was removed (`kept` / `failed`
 *   leave a stale draft that the next Record visit or restart recognises by its draftId).
 */
export type PermanentSaveResult =
  | { kind: 'draft-not-saved'; reason: 'failed' | 'cancelled' | 'conflict' | 'superseded' }
  | { kind: 'dream-not-saved'; error: unknown }
  | { kind: 'saved'; dream: Dream; cleanup: RemoveResult | 'failed' };

/** Attempts to confirm the snapshot when newer (older-content) saves keep overtaking it. */
const SNAPSHOT_ATTEMPTS = 3;

/**
 * The permanent save, in order:
 * 1. persist the exact snapshot as the draft and wait until storage confirms it;
 * 2. create the dream with the production dream store (idempotent per draftId: a retry never
 *    duplicates it or re-rolls its card);
 * 3. retire the draft (no queued or later auto-save may write it again) and remove it only if the
 *    slot still holds it.
 * A cleanup failure never turns a stored dream into a failed save.
 */
export async function saveDreamFromDraft(
  deps: { drafts: DraftStore; addDream: (input: NewDreamInput) => Promise<Dream> },
  snapshot: SaveSnapshot,
): Promise<PermanentSaveResult> {
  const { drafts, addDream } = deps;
  let confirmed = false;
  for (let attempt = 0; attempt < SNAPSHOT_ATTEMPTS && !confirmed; attempt += 1) {
    let result;
    try {
      result = await drafts.save(snapshot.draft);
    } catch {
      return { kind: 'draft-not-saved', reason: 'failed' };
    }
    if (result === 'saved') confirmed = true;
    else if (result !== 'superseded') return { kind: 'draft-not-saved', reason: result };
  }
  if (!confirmed) return { kind: 'draft-not-saved', reason: 'superseded' };

  let dream: Dream;
  try {
    dream = await addDream({ ...snapshot.input });
  } catch (error) {
    return { kind: 'dream-not-saved', error };
  }

  drafts.retire(snapshot.draftId);
  let cleanup: RemoveResult | 'failed';
  try {
    cleanup = await drafts.removeIfOwned(snapshot.draftId);
  } catch {
    cleanup = 'failed';
  }
  return { kind: 'saved', dream, cleanup };
}
