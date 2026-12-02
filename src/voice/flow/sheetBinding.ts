/**
 * Dismissal contract between VoiceFlow, the voice sheet and its owner (Record):
 *
 * - Every way out of the flow (Add to dream, Discard, Cancel recording, the close button,
 *   Android back, Maybe later…) ends in the flow's `closed` state, immediately.
 * - On `closed`, a confirmed text is delivered to the owner first — exactly once — and then the
 *   owner is asked to dismiss the sheet — exactly once. Nothing else ever reaches the dream form.
 * - The owner unmounts the sheet, which disposes the flow; native cleanup continues in the
 *   background and a reopened sheet waits for it.
 *
 * Kept free of React so it is unit-tested; VoiceSheet only wires it to component state.
 */
import type { VoiceFlow, VoiceFlowSnapshot } from './voiceFlow';

export interface VoiceSheetHandlers {
  /** Receives the reviewed transcript once, before the sheet is dismissed. */
  onAddToDream(text: string): void;
  /** Dismisses the sheet (the owner unmounts it). Called once. */
  onClose(): void;
}

export function bindVoiceSheet(
  flow: Pick<VoiceFlow, 'subscribe' | 'snapshot'>,
  handlers: () => VoiceSheetHandlers,
  onSnapshot?: (s: VoiceFlowSnapshot) => void,
): () => void {
  let dismissed = false;
  const handle = (s: VoiceFlowSnapshot) => {
    if (dismissed) return;
    onSnapshot?.(s);
    const view = s.view;
    if (view.step !== 'closed') return;
    dismissed = true;
    const h = handlers();
    if (view.reason === 'confirmed' && view.text) h.onAddToDream(view.text);
    h.onClose();
  };
  const unsubscribe = flow.subscribe(handle);
  handle(flow.snapshot()); // the flow may already be closed
  return () => {
    dismissed = true;
    unsubscribe();
  };
}

/**
 * Owns one voice sheet's flow lifecycle for the React component (kept outside React so the
 * component holds no mutable refs and the whole contract is unit-tested): `mount` creates a fresh
 * flow, binds it and opens it; the returned function unbinds and disposes it (native cleanup then
 * continues in the background). `run` sends a user action to the live flow, if any.
 */
export class VoiceSheetController {
  private flow: VoiceFlow | null = null;
  private readonly create: () => VoiceFlow;

  constructor(create: () => VoiceFlow) {
    this.create = create;
  }

  mount(handlers: () => VoiceSheetHandlers, onSnapshot: (s: VoiceFlowSnapshot) => void): () => void {
    const flow = this.create();
    this.flow = flow;
    const unbind = bindVoiceSheet(flow, handlers, onSnapshot);
    flow.open().catch(() => {});
    return () => {
      unbind();
      if (this.flow === flow) this.flow = null;
      flow.dispose().catch(() => {});
    };
  }

  run(action: (flow: VoiceFlow) => unknown): void {
    const flow = this.flow;
    if (!flow) return;
    const result = action(flow);
    if (result instanceof Promise) result.catch(() => {});
  }

  handleAppState(state: string): void {
    this.flow?.handleAppState(state);
  }
}
