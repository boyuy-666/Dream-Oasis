import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';

import { Dream, DreamEdit, NewDreamInput } from '@/data/types';
import { createDreamStore, DreamStoreStatus } from '@/utils/dreamStore';

/** One app-wide, ordered dream store: its write order and loaded state survive provider remounts. */
export const dreamStore = createDreamStore(AsyncStorage);

interface DreamsValue {
  /** The stored dreams; empty unless `status` is `ready` (never samples in place of unreadable data). */
  dreams: Dream[];
  /** `ready` only after the stored collection was read successfully. */
  status: DreamStoreStatus;
  ready: boolean;
  /** True when loading failed (also while a Retry after that failure is running). */
  loadFailed: boolean;
  /** Reads the stored collection again after a failure (never writes over unreadable data). */
  retry: () => void;
  /**
   * Creates one dream (one card, one rarity roll from the primary emotion). Resolves only after
   * storage accepted the record; rejects without changing anything on invalid input
   * (DreamValidationError), a failed write, or while another creation is still in progress.
   * With a `draftId` it is idempotent: a dream already committed from that draft is returned as-is.
   */
  addDream: (input: NewDreamInput) => Promise<Dream>;
  getDream: (id: string) => Dream | undefined;
  /** True when a dream created from this draft is already stored (the draft is stale). */
  isDraftCommitted: (draftId: string) => boolean;
  /**
   * Edits an existing dream in place (same id, createdAt and generated card).
   * Resolves only after the change is written to storage; rejects (and changes nothing)
   * if the dream is missing or the write fails.
   */
  updateDream: (id: string, edit: DreamEdit) => Promise<Dream>;
  /**
   * Permanently deletes exactly one dream (and its card). Resolves only after storage accepted
   * the change; rejects (and changes nothing) for a missing id, a duplicate request or a failed write.
   * Deleting the last dream stores `[]`, so sample dreams never return.
   */
  deleteDream: (id: string) => Promise<void>;
}

const Ctx = createContext<DreamsValue | null>(null);

const addDream = (input: NewDreamInput) => dreamStore.addDream(input);
const updateDream = (id: string, edit: DreamEdit) => dreamStore.updateDream(id, edit);
const deleteDream = (id: string) => dreamStore.deleteDream(id);
const isDraftCommitted = (draftId: string) => dreamStore.isDraftCommitted(draftId);
const retry = () => { dreamStore.load().catch(() => {}); };

export function DreamsProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(dreamStore.subscribe, dreamStore.getState, dreamStore.getState);

  useEffect(() => {
    dreamStore.load().catch(() => {});
  }, []);

  const { dreams, status } = state;
  const loadFailed = !!state.failure;
  const getDream = useCallback((id: string) => dreams.find((d) => d.id === id), [dreams]);

  const value = useMemo(
    () => ({ dreams, status, ready: status === 'ready', loadFailed, retry, addDream, getDream, isDraftCommitted, updateDream, deleteDream }),
    [dreams, status, loadFailed, getDream],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDreams(): DreamsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDreams must be used inside DreamsProvider');
  return v;
}
