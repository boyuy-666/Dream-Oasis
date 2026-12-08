import { useCallback, useState } from 'react';

import type { Messages } from './messages';
import { useI18n } from './useI18n';

/** Picks a message from the catalogue, e.g. `(m) => m.record.textError`. */
export type MessageRef = (m: Messages) => string;

/**
 * State for a message shown on screen (validation or save errors). It stores which message to
 * show, not its text, so a message that is visible while the language changes is shown in the
 * new language right away. Returns the current text (or null) and a setter taking a MessageRef.
 */
export function useMessageState(): [string | null, (ref: MessageRef | null) => void] {
  const { t } = useI18n();
  const [ref, setRef] = useState<{ pick: MessageRef } | null>(null);
  const set = useCallback((next: MessageRef | null) => setRef(next ? { pick: next } : null), []); // stable, like a state setter
  return [ref ? ref.pick(t) : null, set];
}
