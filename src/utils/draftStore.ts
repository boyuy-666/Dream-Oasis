import { DRAFT_BACKUP_KEY, DRAFT_KEY, DraftLoad, DreamDraft, draftBackupKey, parseDraft, serializeDraft } from '@/utils/dreamDraft';

/** The subset of AsyncStorage the draft store needs (injectable for tests). */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * - `saved`: storage accepted this draft.
 * - `superseded`: skipped because a newer save was requested after it (that one carries newer data).
 * - `cancelled`: skipped because the draft was discarded, finalized or committed after it was requested.
 * - `conflict`: skipped because the active slot holds something this draft may not replace (a
 *   different draft, or an unreadable draft whose exact text has not been preserved).
 */
export type SaveResult = 'saved' | 'superseded' | 'cancelled' | 'conflict';

/** `removed`: the slot no longer holds this draft (also when nothing was stored). `kept`: it holds something else. */
export type RemoveResult = 'removed' | 'kept';

/**
 * - `preserved`: the exact raw text is stored at `key` (written and read back, or an identical
 *   copy already there: `reused`). The active slot may now be reused.
 * - `changed`: the active slot no longer holds this raw text; nothing was written. Inspect it again.
 */
export type BackupResult = { kind: 'preserved'; key: string; reused: boolean } | { kind: 'changed' };

/** Upper bound on backup slots searched (never reached in practice; reaching it fails safely). */
export const MAX_DRAFT_BACKUPS = 1000;

/**
 * Ordered persistence for the single new-dream draft. Every operation runs one after another in
 * the order requested, so a write can never land after (and overwrite) a later write or removal:
 * - each `save` is skipped if a newer `save` was requested in the meantime;
 * - `removeIfOwned` / `cancelPending` / `retire` drop every save requested before them, so a
 *   delayed auto-save can never recreate a discarded or already-saved draft;
 * - a `save` writes only over an empty slot, its own draft or an unreadable draft whose exact text
 *   was preserved (`backupInvalid`); anything else (or a slot that cannot be read) is never replaced.
 *
 * Backups of unreadable drafts: the legacy key `dream-oasis:new-dream-draft:unreadable` is the
 * first, then `…:unreadable:2`, `…:unreadable:3` and so on. An existing backup is never overwritten
 * or deleted; an identical one is reused.
 */
export function createDraftStore(storage: KeyValueStorage, key = DRAFT_KEY, backupKey = DRAFT_BACKUP_KEY) {
  let chain: Promise<unknown> = Promise.resolve();
  let epoch = 0; // bumped by removals/cancellation: saves from an older epoch are dropped
  let seq = 0; // bumped by every save: only the newest queued save writes
  /** Drafts already committed as dreams: never written again (for the lifetime of this store). */
  const retired = new Set<string>();
  /** Unreadable raw values whose exact text was verified in a backup during this session. */
  const preserved = new Set<string>();

  const enqueue = <T,>(op: () => Promise<T>): Promise<T> => {
    const run = chain.catch(() => {}).then(op);
    chain = run;
    return run;
  };

  /** Whether `draftId` may replace what the active slot holds now. */
  const mayReplace = (current: string | null, draftId: string): boolean => {
    if (current === null || preserved.has(current)) return true;
    const stored = parseDraft(current);
    return stored.kind === 'ok' && stored.draft.draftId === draftId;
  };

  return {
    /** Reads the stored draft (after any queued writes). Rejects only if storage cannot be read. */
    load(): Promise<DraftLoad> {
      return enqueue(async () => parseDraft(await storage.getItem(key)));
    },

    save(draft: DreamDraft): Promise<SaveResult> {
      const myEpoch = epoch;
      const mySeq = ++seq;
      const id = draft.draftId;
      const value = serializeDraft(draft); // captured now: later form changes cannot leak in
      return enqueue(async () => {
        if (myEpoch !== epoch || retired.has(id)) return 'cancelled';
        if (mySeq !== seq) return 'superseded';
        // Ownership is checked against storage itself; a failed read rejects (never "empty").
        if (!mayReplace(await storage.getItem(key), id)) return 'conflict';
        await storage.setItem(key, value);
        return 'saved';
      });
    },

    /**
     * Cancels every queued save, then removes the stored draft only if it is this draft.
     * A different or unreadable stored draft is left untouched (`kept`). Rejects if storage fails
     * (the stored draft is then not known to be removed).
     */
    removeIfOwned(draftId: string): Promise<RemoveResult> {
      epoch += 1;
      return enqueue(async () => {
        const stored = parseDraft(await storage.getItem(key));
        if (stored.kind === 'none') return 'removed';
        if (stored.kind === 'ok' && stored.draft.draftId === draftId) {
          await storage.removeItem(key);
          return 'removed';
        }
        return 'kept';
      });
    },

    /** Drops every save requested so far (without touching storage). */
    cancelPending(): void {
      epoch += 1;
    },

    /** This draft became a dream: drop its queued saves and never write it again. */
    retire(draftId: string): void {
      retired.add(draftId);
      epoch += 1;
    },

    /**
     * Copies an unreadable draft aside before the slot may be reused, without overwriting any
     * existing backup. Runs in order with every other operation and acts only if the active slot
     * still holds exactly `raw`. Rejects (nothing reported as preserved) if any read or write fails
     * or the copy cannot be verified.
     */
    backupInvalid(raw: string): Promise<BackupResult> {
      return enqueue(async (): Promise<BackupResult> => {
        if ((await storage.getItem(key)) !== raw) return { kind: 'changed' };
        for (let n = 1; n <= MAX_DRAFT_BACKUPS; n += 1) {
          const slot = draftBackupKey(n, backupKey);
          const existing = await storage.getItem(slot);
          if (existing === raw) {
            preserved.add(raw);
            return { kind: 'preserved', key: slot, reused: true };
          }
          if (existing !== null) continue; // a different backup: never overwritten
          await storage.setItem(slot, raw);
          if ((await storage.getItem(slot)) !== raw) throw new Error('Draft backup could not be verified');
          preserved.add(raw);
          return { kind: 'preserved', key: slot, reused: false };
        }
        throw new Error('No free draft backup slot');
      });
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
