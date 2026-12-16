import { SAMPLE_DREAMS } from '@/data/sampleDreams';
import { Dream, DreamEdit, NewDreamInput, Rarity } from '@/data/types';
import { createDreamRecord, findByDraftId } from '@/utils/dreamCreate';
import { removeDream } from '@/utils/dreamDelete';
import { applyDreamEdit } from '@/utils/dreamEdit';
import type { KeyValueStorage } from '@/utils/draftStore';

/** The permanent dream collection. Never change this key. */
export const DREAMS_KEY = 'dream-oasis:dreams:v1';

/**
 * - `loading`: the stored collection is being read (or a Retry is running).
 * - `ready`: the stored collection was read successfully; changes are allowed.
 * - `failed`: it could not be read, or a first-launch write failed. Nothing is shown in place of
 *   the user's data and no change is accepted; storage is left exactly as it was.
 */
export type DreamStoreStatus = 'loading' | 'ready' | 'failed';

/**
 * Why loading failed (for tests and diagnostics; the UI shows one message for all of them).
 * - `read`: storage rejected the read (or returned something that is not text or null).
 * - `empty`: the stored value is an empty string (not the same as a missing key).
 * - `json`: the stored value is not valid JSON.
 * - `not-array`: valid JSON, but not a list of dreams.
 * - `record`: a stored record is structurally unusable (see `isUsableRecord`).
 * - `duplicate-id`: two records share an id, so an edit or delete would be ambiguous.
 * - `duplicate-draft-id`: two records share a non-empty `draftId`, so draft reconciliation and
 *   idempotent creation would be ambiguous.
 * - `seed-write`: the key was missing and the first-launch samples could not be written.
 * `index` is the position of the (first) offending record, or of the second record of a pair.
 */
export type DreamLoadFailure = 'read' | 'empty' | 'json' | 'not-array' | 'record' | 'duplicate-id' | 'duplicate-draft-id' | 'seed-write';

export interface DreamStoreState {
  status: DreamStoreStatus;
  /** The latest committed list (what storage accepted); always empty unless `ready`. */
  dreams: Dream[];
  /** Set while `failed`, and kept while a Retry after a failure is `loading`. */
  failure?: { reason: DreamLoadFailure; index?: number };
}

/** A change was requested while the stored collection is not loaded (loading or failed). */
export class DreamStoreUnavailableError extends Error {
  constructor() {
    super('Dream storage is not available');
  }
}

/**
 * A change would have produced a collection that could not be loaded safely again (an unusable
 * record or an ambiguous id). Nothing was written.
 */
export class DreamIntegrityError extends Error {
  constructor(public readonly problem: CollectionProblem) {
    super(`Refused to store an unsafe dream collection (${problem.reason} at ${problem.index})`);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStringList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const optional = (v: unknown, check: (x: unknown) => boolean) => v === undefined || check(v);
const CARD_TEXT_FIELDS = ['title', 'rarity', 'element', 'interpretation'] as const;
/** Every rarity the app has ever stored (unchanged since Phase 1). */
const RARITIES: readonly string[] = ['common', 'rare', 'epic', 'legendary'] satisfies Rarity[];

/**
 * The minimum every screen needs to display and edit a stored dream without crashing:
 * - a non-empty string `id`; string `text` and `createdAt`; `title` a string if present;
 * - `draftId` a string if present;
 * - a card with string title, element and interpretation, a string list of symbols, and one of the
 *   four rarities (the card shape and rarities have not changed since Phase 1);
 * - `details`, if present, an object whose known fields have their stored types: `people` and
 *   `tags` string lists, `place` a string, `vividness` a finite number, `lucid` a boolean.
 * Fields added later (`moods`, `dreamDate`, `title`, `details`, `motif`, `draftId`) may be absent.
 * Deliberately not checked (shown with safe fallbacks, never repaired): `mood` and `moods` values,
 * `dreamDate` and `createdAt` contents (an invalid one is shown as Unknown Date), `motif`, and
 * unknown extra fields, which are kept as they are.
 */
export function isUsableRecord(v: unknown): boolean {
  if (!isObject(v)) return false;
  if (typeof v.id !== 'string' || !v.id || typeof v.text !== 'string' || typeof v.createdAt !== 'string') return false;
  if (!optional(v.title, (x) => typeof x === 'string') || !optional(v.draftId, (x) => typeof x === 'string')) return false;
  const card = v.card;
  if (!isObject(card) || !CARD_TEXT_FIELDS.every((k) => typeof card[k] === 'string')) return false;
  if (!RARITIES.includes(card.rarity as string) || !isStringList(card.symbols)) return false;
  if (v.details === undefined) return true;
  const d = v.details;
  return isObject(d)
    && optional(d.people, isStringList) && optional(d.tags, isStringList)
    && optional(d.place, (x) => typeof x === 'string')
    && optional(d.vividness, (x) => typeof x === 'number' && Number.isFinite(x))
    && optional(d.lucid, (x) => typeof x === 'boolean');
}

export interface CollectionProblem {
  reason: 'record' | 'duplicate-id' | 'duplicate-draft-id';
  index: number;
}

/**
 * The first reason a list cannot be used as the dream collection, or null: an unusable record,
 * two records with the same id, or two records with the same non-empty `draftId`. Nothing is
 * repaired: the caller fails safely (load) or refuses the change (mutation).
 */
export function findCollectionProblem(list: readonly unknown[]): CollectionProblem | null {
  const ids = new Set<string>();
  const draftIds = new Set<string>();
  for (let index = 0; index < list.length; index += 1) {
    const d = list[index];
    if (!isUsableRecord(d)) return { reason: 'record', index };
    const { id, draftId } = d as Dream;
    if (ids.has(id)) return { reason: 'duplicate-id', index };
    ids.add(id);
    if (draftId) {
      if (draftIds.has(draftId)) return { reason: 'duplicate-draft-id', index };
      draftIds.add(draftId);
    }
  }
  return null;
}

export type ParsedDreams = { ok: true; dreams: Dream[] } | { ok: false; reason: DreamLoadFailure; index?: number };

/**
 * Reads a stored (non-null) collection. Never throws. Accepts it only as a whole: one unusable
 * record fails the whole load, so a later whole-list write can never drop a record that was
 * filtered out.
 */
export function parseStoredDreams(raw: string): ParsedDreams {
  if (raw === '') return { ok: false, reason: 'empty' };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'json' };
  }
  if (!Array.isArray(value)) return { ok: false, reason: 'not-array' };
  const problem = findCollectionProblem(value);
  if (problem) return { ok: false, ...problem };
  return { ok: true, dreams: value as Dream[] };
}

interface Options {
  key?: string;
  /** Dreams shown on a first launch (and written before the app opens). Injectable for tests. */
  samples?: () => Dream[];
}

/**
 * Ordered persistence for the permanent dream collection, independent of React (DreamsContext is
 * the React adapter).
 * - Loading: only a missing key (`null`) is a first launch (samples are written, then shown).
 *   Any read failure or unreadable value leaves storage untouched and the store `failed`;
 *   `load()` again is the Retry.
 * - Changes are accepted only while `ready`. Every change (create, edit, delete) is one
 *   read-modify-write step run strictly in order: a step computes its list from the previous
 *   step's result, persists it, and only then updates the committed state. An older write can
 *   never land after, or be computed without, a newer change.
 */
export function createDreamStore(storage: KeyValueStorage, { key = DREAMS_KEY, samples = () => SAMPLE_DREAMS }: Options = {}) {
  let state: DreamStoreState = { status: 'loading', dreams: [] };
  const listeners = new Set<() => void>();
  let chain: Promise<unknown> = Promise.resolve();
  let loading: Promise<DreamStoreState> | null = null;
  const deleting = new Set<string>();
  let creating = false;

  const setState = (next: DreamStoreState) => {
    state = next;
    for (const l of listeners) l();
  };

  const enqueue = <T,>(op: () => Promise<T>): Promise<T> => {
    const run = chain.catch(() => {}).then(op);
    chain = run;
    return run;
  };

  /** One load attempt. Never throws; never writes except the first-launch samples. */
  const loadOnce = async (): Promise<DreamStoreState> => {
    const fail = (reason: DreamLoadFailure, index?: number): DreamStoreState => {
      setState({ status: 'failed', dreams: [], failure: index === undefined ? { reason } : { reason, index } });
      return state;
    };
    let raw: unknown;
    try {
      raw = await storage.getItem(key);
    } catch {
      return fail('read');
    }
    if (raw === null) {
      const list = samples();
      try {
        await storage.setItem(key, JSON.stringify(list));
      } catch {
        return fail('seed-write');
      }
      setState({ status: 'ready', dreams: list });
      return state;
    }
    if (typeof raw !== 'string') return fail('read');
    const parsed = parseStoredDreams(raw);
    if (!parsed.ok) return fail(parsed.reason, parsed.index);
    setState({ status: 'ready', dreams: parsed.dreams });
    return state;
  };

  /** Runs one ordered change: `fn` sees the latest list; its result is persisted before state changes. */
  const mutate = <T,>(fn: (current: Dream[]) => { next: Dream[]; result: T }): Promise<T> => {
    if (state.status !== 'ready') return Promise.reject(new DreamStoreUnavailableError());
    return enqueue(async () => {
      if (state.status !== 'ready') throw new DreamStoreUnavailableError();
      const { next, result } = fn(state.dreams);
      if (next !== state.dreams) {
        // Never store a collection that could not be loaded safely again (nothing is written).
        const problem = findCollectionProblem(next);
        if (problem) throw new DreamIntegrityError(problem);
        await storage.setItem(key, JSON.stringify(next)); // throws -> nothing below runs
        setState({ status: 'ready', dreams: next });
      }
      return result;
    });
  };

  return {
    getState: (): DreamStoreState => state,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /**
     * Loads the stored collection; after a failure, the Retry. Safe to call repeatedly: calls
     * during a load share it, and once `ready` the committed state is returned as is (never
     * re-read, so a newer committed change is never replaced by an older read).
     */
    load(): Promise<DreamStoreState> {
      if (state.status === 'ready') return Promise.resolve(state);
      if (!loading) {
        // Register the attempt before any subscriber is notified, and read only after that: a
        // subscriber that calls load() again (synchronously) shares this attempt instead of
        // starting a second read.
        let start!: () => void;
        const attempt = new Promise<void>((resolve) => { start = resolve; }).then(loadOnce);
        loading = attempt;
        attempt.finally(() => { if (loading === attempt) loading = null; }).catch(() => {});
        if (state.status === 'failed') setState({ ...state, status: 'loading' });
        start();
      }
      return loading;
    },

    /**
     * Creates one dream (one card, one rarity roll from the primary emotion). Resolves only after
     * storage accepted the record; rejects without changing anything on invalid input
     * (DreamValidationError), a failed write, unavailable storage (DreamStoreUnavailableError), or
     * while another creation is still in progress. With a `draftId` it is idempotent: a dream
     * already committed from that draft is returned as-is.
     */
    async addDream(input: NewDreamInput, now: () => Date = () => new Date()): Promise<Dream> {
      if (creating) throw new Error('A dream is already being saved');
      creating = true;
      try {
        return await mutate((current) => {
          const { next, dream } = createDreamRecord(current, input, now());
          return { next, result: dream };
        });
      } finally {
        creating = false;
      }
    },

    /**
     * True when a dream created from this draft is already stored (the draft is stale). Throws
     * DreamStoreUnavailableError unless `ready`: stale-draft reconciliation never runs against an
     * unverified list.
     */
    isDraftCommitted(draftId: string): boolean {
      if (state.status !== 'ready') throw new DreamStoreUnavailableError();
      return !!findByDraftId(state.dreams, draftId);
    },

    /**
     * Edits an existing dream in place (same id, createdAt and generated card). Resolves only after
     * the change is written to storage; rejects (and changes nothing) if the dream is missing, the
     * write fails or storage is unavailable.
     */
    updateDream: (id: string, edit: DreamEdit): Promise<Dream> => mutate((current) => {
      const index = current.findIndex((d) => d.id === id);
      if (index < 0) throw new Error(`Dream ${id} not found`);
      const updated = applyDreamEdit(current[index], edit);
      return { next: current.map((d, i) => (i === index ? updated : d)), result: updated };
    }),

    /**
     * Permanently deletes exactly one dream (and its card). Resolves only after storage accepted
     * the change; rejects (and changes nothing) for a missing id, a duplicate request, a failed
     * write or unavailable storage. Deleting the last dream stores `[]`, so sample dreams never return.
     */
    async deleteDream(id: string): Promise<void> {
      if (deleting.has(id)) throw new Error(`Dream ${id} is already being deleted`);
      deleting.add(id);
      try {
        await mutate((current) => ({ next: removeDream(current, id), result: undefined })); // throws if missing
      } finally {
        deleting.delete(id);
      }
    },
  };
}

export type DreamStore = ReturnType<typeof createDreamStore>;
