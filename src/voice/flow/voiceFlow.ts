/**
 * The production voice flow behind the microphone button on Record:
 *
 *   open → (model ready?) ──no──→ setup (confirm download · progress · verify) ──→ ready
 *            │yes                                                              │
 *            ↓                                                                 ↓
 *         recording (real waveform, 60 s max, no inference) ── finish ──→ transcribing (Small, 2 threads)
 *                                                                              ↓
 *                     review (editable) ── Add to Dream → confirmed (text returned exactly once)
 *                        │  Record again · Retry · Discard
 *                     no-speech / transcription-error (recording kept for Retry)
 *
 * Guarantees: Whisper never runs while recording; one transcription at a time, and results of
 * an older run (cancelled, retried, closed) are ignored; the temporary WAV is released only after
 * the native job settled; the engine is released when the flow closes, after any native work has
 * settled; reopening waits for that teardown. Nothing here touches dream storage: the caller
 * appends confirmed text to its own form. Pure TypeScript with injected dependencies (unit-tested).
 */
import type { MicPermission } from '../audio/types';
import type { RecordedAudio, RecordingSession, RecordingSnapshot } from '../audio/recordingSession';
import type { RecordingStore } from '../audio/recordingFiles';
import type { SpeechEngine, SpeechLanguage } from '../engine/types';
import { toVoiceError, VoiceError } from '../errors';
import type { WhisperModelId } from '../models/catalog';
import type { ModelManager } from '../models/modelManager';
import { DEFAULT_VOICE_LANGUAGE, KeyValueStorage, loadVoiceLanguage, saveVoiceLanguage } from '../preferences';
import { cleanTranscript, hasMeaningfulText, looksLikeHallucination } from '../transcript';
import type { ModelSetup, ModelSetupState } from './modelSetup';

/** Inference threads for the first production configuration (Milestone 2 device tests). */
export const VOICE_THREADS = 2;

export type TranscribePhase = 'loading' | 'transcribing' | 'paused';

export type VoiceView =
  /** Checking the model, or waiting for a previous voice session's native cleanup. */
  | { step: 'starting' }
  | { step: 'setup'; setup: ModelSetupState }
  | { step: 'recording'; rec: RecordingSnapshot }
  | { step: 'mic-error'; error: VoiceError; permission: MicPermission | null }
  | { step: 'transcribing'; phase: TranscribePhase }
  | { step: 'review'; text: string; rawText: string; silent: boolean; possibleHallucination: boolean }
  | { step: 'no-speech'; silent: boolean }
  | { step: 'transcription-error'; error: VoiceError; needsModel: boolean }
  | { step: 'closed'; reason: 'confirmed' | 'discarded' };

export interface VoiceFlowSnapshot {
  view: VoiceView;
  language: SpeechLanguage;
  /** Duration of the recording kept for Retry (0 when there is none). */
  recordingMs: number;
}

export interface VoiceFlowDeps {
  setup: ModelSetup;
  manager: Pick<ModelManager, 'prepareForLoad'>;
  engine: SpeechEngine;
  store: RecordingStore;
  createSession(): RecordingSession;
  storage: KeyValueStorage;
  whenMicrophoneFree(timeoutMs: number): Promise<boolean>;
  modelId: WhisperModelId;
  threads?: number;
}

const MODEL_ERRORS = new Set(['model-evicted', 'model-missing', 'model-corrupt']);

/** Native work (transcription, engine release) still settling from closed voice flows, app-wide. */
let pendingTeardown: Promise<void> = Promise.resolve();

/** Resolves when every closed voice flow has finished its native cleanup (or after `timeoutMs`). */
export function voiceTeardownSettled(timeoutMs = 15000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    pendingTeardown.then(() => { clearTimeout(timer); resolve(); });
  });
}

export class VoiceFlow {
  private readonly deps: VoiceFlowDeps;
  private readonly threads: number;
  private view: VoiceView = { step: 'starting' };
  private language: SpeechLanguage = DEFAULT_VOICE_LANGUAGE;
  private languageChosen = false;
  private session: RecordingSession | null = null;
  private unsubscribeSession: (() => void) | null = null;
  private unsubscribeSetup: (() => void) | null = null;
  private audio: RecordedAudio | null = null;
  private runId = 0;
  private stopCurrent: (() => Promise<void>) | null = null;
  /** Settles when the latest transcription run (load + native job + file release) is over. */
  private inflight: Promise<void> = Promise.resolve();
  private appActive = true;
  private pausedForBackground = false;
  private confirmed = false;
  private disposed = false;
  private listeners = new Set<(s: VoiceFlowSnapshot) => void>();

  constructor(deps: VoiceFlowDeps) {
    this.deps = deps;
    this.threads = deps.threads ?? VOICE_THREADS;
  }

  snapshot(): VoiceFlowSnapshot {
    return { view: this.view, language: this.language, recordingMs: this.audio?.durationMs ?? 0 };
  }

  subscribe(listener: (s: VoiceFlowSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Entry point (microphone tapped): ready model → recording starts; otherwise the setup screen. */
  async open(): Promise<void> {
    this.set({ step: 'starting' });
    loadVoiceLanguage(this.deps.storage).then((l) => {
      if (!this.languageChosen && !this.disposed) { this.language = l; this.emit(); }
    }).catch(() => {});
    await voiceTeardownSettled(); // a previous voice session may still be releasing native resources
    if (this.disposed) return;
    try { this.deps.store.cleanup(); } catch { /* leftovers from a crash; files in use are skipped */ }
    const state = await this.deps.setup.check();
    if (this.disposed) return;
    if (state.kind === 'ready') {
      await this.startRecording();
      return;
    }
    this.showSetup();
  }

  // ---- first-use setup ------------------------------------------------------------------

  /** The user confirmed the one-time download. */
  download(): void {
    if (this.view.step !== 'setup') return;
    this.deps.setup.startDownload();
  }

  cancelDownload(): void {
    if (this.view.step !== 'setup') return;
    this.deps.setup.cancelDownload();
  }

  private showSetup() {
    this.unsubscribeSetup?.();
    this.unsubscribeSetup = this.deps.setup.subscribe((s) => {
      if (this.view.step === 'setup') this.set({ step: 'setup', setup: s });
    });
    this.set({ step: 'setup', setup: this.deps.setup.snapshot() });
  }

  // ---- recording ----------------------------------------------------------------------------

  /** Starts recording (asks for microphone permission the first time). Never runs inference. */
  async startRecording(): Promise<void> {
    if (this.disposed) return;
    const step = this.view.step;
    if (step === 'recording' || step === 'transcribing' || step === 'closed') return;
    if (step === 'setup' && this.deps.setup.snapshot().kind !== 'ready') return;
    this.unsubscribeSetup?.();
    this.unsubscribeSetup = null;
    this.audio = null;
    this.set({ step: 'starting' });
    // A previous recording (this flow or a closed one) may still be releasing the microphone.
    const free = await this.deps.whenMicrophoneFree(5000);
    if (this.disposed) return;
    if (!free) {
      this.set({ step: 'mic-error', error: new VoiceError('recording-busy'), permission: null });
      return;
    }
    const session = this.ensureSession();
    const started = await session.start();
    if (this.disposed) return;
    if (!started && this.view.step === 'starting') {
      const snap = session.snapshot();
      this.set({ step: 'mic-error', error: snap.error ?? new VoiceError('recording-busy'), permission: snap.permission });
    }
  }

  /** Finish Recording: stops the microphone; transcription starts automatically. */
  finishRecording(): void {
    if (this.view.step === 'recording' && this.view.rec.state === 'recording') void this.session?.stop('user');
  }

  /** Cancel while recording: discards the audio and closes. */
  async cancelRecording(): Promise<void> {
    await this.session?.cancel();
    this.close('discarded');
  }

  private ensureSession(): RecordingSession {
    if (this.session) return this.session;
    const session = this.deps.createSession();
    this.session = session;
    this.unsubscribeSession = session.subscribe((rec) => this.onRecording(rec));
    return session;
  }

  private onRecording(rec: RecordingSnapshot) {
    if (this.disposed || this.view.step === 'closed') return;
    switch (rec.state) {
      case 'requesting-permission':
      case 'starting':
      case 'recording':
      case 'stopping':
        this.set({ step: 'recording', rec });
        return;
      case 'recorded':
        if (rec.result) {
          this.audio = rec.result;
          queueMicrotask(() => this.session?.discard()); // one copy of the audio, here
          void this.transcribe();
        }
        return;
      case 'failed':
        if (rec.error) this.set({ step: 'mic-error', error: rec.error, permission: rec.permission });
        return;
      default:
        return; // idle / cancelled: handled by the action that caused them
    }
  }

  // ---- language -----------------------------------------------------------------------------

  /** English or Mandarin; remembered for next time. Used by the next transcription. */
  setLanguage(language: SpeechLanguage): void {
    if (this.view.step === 'transcribing' || language === this.language) return;
    this.language = language;
    this.languageChosen = true;
    void saveVoiceLanguage(this.deps.storage, language);
    this.emit();
  }

  // ---- transcription ------------------------------------------------------------------------

  /** Transcribes the kept recording again (after a failure, no speech, a cancel or a language change). */
  retry(): void {
    const step = this.view.step;
    if (!this.audio || !(step === 'transcription-error' || step === 'no-speech' || step === 'review')) return;
    void this.transcribe();
  }

  /** Stops a running transcription; the recording is kept so it can be retried. */
  async cancelTranscription(): Promise<void> {
    if (this.view.step !== 'transcribing') return;
    this.runId++;
    this.pausedForBackground = false;
    const stop = this.stopCurrent;
    this.set({ step: 'transcription-error', error: new VoiceError('transcription-failed', 'cancelled'), needsModel: false });
    if (stop) await stop().catch(() => undefined);
  }

  private async transcribe(): Promise<void> {
    const audio = this.audio;
    if (!audio || this.disposed) return;
    const id = ++this.runId;
    this.set({ step: 'transcribing', phase: this.appActive ? 'loading' : 'paused' });
    await this.inflight.catch(() => undefined); // never overlap the previous native job
    if (id !== this.runId || this.disposed) return;
    if (!this.appActive) {
      // Never start GPU work in the background; resume when the app is active again.
      this.pausedForBackground = true;
      this.set({ step: 'transcribing', phase: 'paused' });
      return;
    }
    let settle!: () => void;
    this.inflight = new Promise<void>((resolve) => { settle = resolve; });
    const { engine, manager, store, modelId } = this.deps;
    let fileName: string | null = null;
    try {
      const saved = store.save(audio.pcm, audio.format);
      fileName = saved.name;
      if (!(engine.isLoaded() && engine.loadedModelId() === modelId)) {
        await engine.release();
        const uri = manager.prepareForLoad(modelId); // re-checked on disk before every load
        if (id !== this.runId || this.disposed) return;
        await engine.load({ modelId, modelUri: uri, useGpu: true }); // Metal, CPU fallback
      }
      if (id !== this.runId || this.disposed || !this.appActive) {
        if (!this.appActive && id === this.runId) this.pausedForBackground = true;
        return;
      }
      this.set({ step: 'transcribing', phase: 'transcribing' });
      const job = engine.transcribeFile(saved.uri, { language: this.language, threads: this.threads });
      this.stopCurrent = job.stop;
      const result = await job.promise; // the native job has settled after this line
      this.stopCurrent = null;
      if (id !== this.runId || this.disposed) return;
      if (result.aborted) {
        if (this.pausedForBackground) this.set({ step: 'transcribing', phase: 'paused' });
        else this.set({ step: 'transcription-error', error: new VoiceError('transcription-failed', 'cancelled'), needsModel: false });
        return;
      }
      const text = cleanTranscript(result.text);
      if (!hasMeaningfulText(text)) {
        this.set({ step: 'no-speech', silent: audio.silent });
        return;
      }
      this.set({ step: 'review', text, rawText: result.text, silent: audio.silent, possibleHallucination: audio.silent || looksLikeHallucination(text) });
    } catch (e) {
      this.stopCurrent = null;
      if (id !== this.runId || this.disposed) return;
      const error = toVoiceError(e, 'transcription-failed');
      const needsModel = MODEL_ERRORS.has(error.code);
      if (needsModel) this.deps.setup.markEvicted();
      this.set({ step: 'transcription-error', error, needsModel });
    } finally {
      // Reached only after load/transcription settled: whisper.rn no longer reads the file.
      if (fileName) {
        try { store.release(fileName); } catch { /* removed as an orphan later */ }
      }
      settle();
    }
  }

  /** After a model error: go to setup (download again), keeping the recording for later. */
  async redownloadModel(): Promise<void> {
    if (this.view.step !== 'transcription-error') return;
    await this.deps.setup.check();
    this.showSetup();
  }

  /** From setup (model ready again) back to transcribing the kept recording. */
  transcribeKeptRecording(): void {
    if (this.view.step === 'setup' && this.audio && this.deps.setup.snapshot().kind === 'ready') {
      this.unsubscribeSetup?.();
      this.unsubscribeSetup = null;
      void this.transcribe();
    }
  }

  hasKeptRecording(): boolean {
    return this.audio !== null;
  }

  // ---- review -------------------------------------------------------------------------------

  setReviewText(text: string): void {
    if (this.view.step !== 'review') return;
    this.set({ ...this.view, text });
  }

  /**
   * Add to Dream: returns the reviewed text exactly once (null on repeated taps, empty text or
   * any other state) and closes the flow. The caller appends it to its form.
   */
  confirm(): string | null {
    if (this.confirmed || this.view.step !== 'review') return null;
    const text = this.view.text.trim();
    if (!text) return null;
    this.confirmed = true;
    this.close('confirmed');
    return text;
  }

  /** Record Again: drops the recording and transcript and starts a new recording. */
  async recordAgain(): Promise<void> {
    const step = this.view.step;
    if (step === 'recording' || step === 'transcribing' || step === 'closed') return;
    this.runId++;
    this.audio = null;
    await this.startRecording();
  }

  /** Discard: drops everything and closes. Existing dream text is never touched. */
  async discard(): Promise<void> {
    if (this.view.step === 'recording') await this.session?.cancel();
    if (this.view.step === 'transcribing') await this.cancelTranscription();
    this.close('discarded');
  }

  // ---- lifecycle ----------------------------------------------------------------------------

  /** Pass React Native AppState changes. */
  handleAppState(state: string): void {
    const wasActive = this.appActive;
    // Only the background stops GPU work; "inactive" (permission prompt, Control Center, a banner) does not.
    this.appActive = state !== 'background';
    this.session?.handleAppState(state); // recording stops (and keeps its audio) in the background
    if (state === 'background' && this.view.step === 'transcribing' && this.view.phase !== 'paused') {
      this.pausedForBackground = true;
      const stop = this.stopCurrent;
      this.set({ step: 'transcribing', phase: 'paused' });
      if (stop) void stop().catch(() => undefined);
    }
    if (this.appActive && !wasActive && this.pausedForBackground && this.audio && !this.disposed) {
      this.pausedForBackground = false;
      void this.transcribe();
    }
  }

  /**
   * Closes the flow (sheet dismissed, confirmed or discarded): stops the microphone and any
   * transcription, then — once native work has settled — releases the temporary file and the
   * model's memory. Reopening the flow waits for this.
   */
  dispose(): Promise<void> {
    if (this.disposed) return pendingTeardown;
    this.disposed = true;
    this.runId++;
    this.audio = null;
    this.unsubscribeSetup?.();
    this.unsubscribeSession?.();
    const stop = this.stopCurrent;
    this.stopCurrent = null;
    const session = this.session;
    const inflight = this.inflight;
    const { engine } = this.deps;
    const teardown = (async () => {
      if (stop) await stop().catch(() => undefined);
      await Promise.all([session?.dispose().catch(() => undefined), inflight.catch(() => undefined)]);
      try { await engine.release(); } catch { /* busy elsewhere; released on its next load */ }
    })();
    pendingTeardown = Promise.all([pendingTeardown, teardown]).then(() => undefined);
    this.listeners.clear();
    return teardown;
  }

  private close(reason: 'confirmed' | 'discarded') {
    this.audio = null;
    this.set({ step: 'closed', reason });
  }

  private set(view: VoiceView) {
    if (this.view.step === 'closed' && view.step !== 'closed') return;
    this.view = view;
    this.emit();
  }

  private emit() {
    const s = this.snapshot();
    for (const l of this.listeners) {
      try { l(s); } catch { /* UI listeners never break the flow */ }
    }
  }
}
