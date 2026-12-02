/**
 * The production voice flow behind the Speak button on Record:
 *
 *   open → (previous cleanup done?) ──no──→ busy (Retry / Close)
 *            │yes
 *            ↓
 *          (model ready?) ──no──→ setup (confirm download · progress · verify) ──→ ready
 *            │yes                                                              │
 *            ↓                                                                 ↓
 *         recording (real waveform, 60 s max, no inference) ── finish ──→ transcribing (Small, 2 threads)
 *            │ app left the screen while the microphone started → interrupted   ↓
 *                     review (editable) ── Add to dream → closed(confirmed, text)
 *                        │  Record again · Transcribe again · Discard
 *                     no-speech / transcription-error (recording kept for Retry)
 *
 * Dismissal contract: every way out ends in `{ step: 'closed' }` — immediately, so the UI can
 * dismiss at once — and native cleanup continues in `dispose()`. A confirmed close carries the
 * text, handed out exactly once. Guarantees: Whisper never runs while recording; all engine work
 * goes through one serial queue (see SerialSpeechEngine), so jobs, loads, releases and late aborts
 * never overlap; results of older runs are ignored; the temporary WAV is released only after the
 * native job settled; a new recording or session never starts while earlier native work is
 * unresolved (a bounded wait, then a recoverable busy state — never a silent proceed). Nothing
 * here touches dream storage. Pure TypeScript with injected dependencies (unit-tested).
 */
import type { MicPermission } from '../audio/types';
import type { RecordedAudio, RecordingSession, RecordingSnapshot } from '../audio/recordingSession';
import type { RecordingStore } from '../audio/recordingFiles';
import { serialEngine, SerialSpeechEngine } from '../engine/serialEngine';
import { AUTO_DETECT, type RecognitionLanguage, type SpeechEngine } from '../engine/types';
import { toVoiceError, VoiceError } from '../errors';
import type { WhisperModelId } from '../models/catalog';
import type { ModelManager } from '../models/modelManager';
import { presentTranscript, type ScriptConversionResult, type ScriptConverter } from '../scriptConversion';
import { cleanTranscript, hasMeaningfulText, looksLikeHallucination } from '../transcript';
import type { ModelSetup, ModelSetupState } from './modelSetup';

/** Inference threads for the first production configuration (Milestone 2 device tests). */
export const VOICE_THREADS = 2;

/**
 * The production recognition settings, fixed: Whisper detects the spoken language ('auto') and
 * transcribes it in that language (WhisperEngine always sends translate: false) with 2 threads.
 * Nothing configures them — not the UI language, not a stored preference, not a caller. Only the
 * development Voice Lab, which drives the engine directly, chooses a language.
 */
export const PRODUCTION_RECOGNITION: Readonly<{ language: RecognitionLanguage; threads: number }> = Object.freeze({
  language: AUTO_DETECT,
  threads: VOICE_THREADS,
});
/** How long to wait for earlier native cleanup before showing the busy state. */
export const CLEANUP_WAIT_MS = 10_000;
/** How long to wait for the microphone to be released before showing the busy state. */
export const MICROPHONE_WAIT_MS = 5_000;

export type TranscribePhase = 'loading' | 'transcribing' | 'paused';

export type VoiceView =
  /** Checking the model, or waiting (bounded) for earlier native cleanup. */
  | { step: 'starting' }
  /** Earlier native work has not finished in time: nothing new starts until it has. Retry / Close. */
  | { step: 'busy'; reason: BusyReason }
  | { step: 'setup'; setup: ModelSetupState }
  | { step: 'recording'; rec: RecordingSnapshot }
  /** The microphone was starting when the app left the screen; nothing restarts on its own. */
  | { step: 'interrupted' }
  | { step: 'mic-error'; error: VoiceError; permission: MicPermission | null }
  | { step: 'transcribing'; phase: TranscribePhase }
  | {
    /** Editable text: the transcript as presented (Chinese in Simplified characters), then the user's edits. */
    step: 'review'; text: string;
    /** Whisper's original output, kept unchanged for the whole review session. */
    rawText: string;
    silent: boolean; possibleHallucination: boolean;
    /** Language Whisper detected (e.g. "en", "zh"); kept for diagnostics, not shown to users. */
    detectedLanguage: string;
    /** Traditional → Simplified conversion of the presented text (diagnostics; 'failed' keeps the original). */
    scriptConversion: ScriptConversionResult;
  }
  | { step: 'no-speech'; silent: boolean }
  | { step: 'transcription-error'; error: VoiceError; needsModel: boolean }
  /** Final. `text` is set only for a confirmed close (Add to dream). */
  | { step: 'closed'; reason: 'confirmed' | 'discarded'; text?: string };

/** What a busy state is waiting for: a closed sheet's cleanup, the microphone, or the previous transcription. */
export type BusyReason = 'cleanup' | 'microphone' | 'transcription';

export interface VoiceFlowSnapshot {
  view: VoiceView;
  /** Recognition language sent to Whisper: always 'auto' in production (never the UI language). */
  language: RecognitionLanguage;
  /** Duration of the recording kept for Retry (0 when there is none). */
  recordingMs: number;
}

export interface VoiceFlowDeps {
  setup: ModelSetup;
  manager: Pick<ModelManager, 'prepareForLoad'>;
  engine: SpeechEngine;
  store: RecordingStore;
  createSession(): RecordingSession;
  whenMicrophoneFree(timeoutMs: number): Promise<boolean>;
  modelId: WhisperModelId;
  /** Chinese script converter (tests inject one; default: the shared offline OpenCC converter). */
  scriptConverter?: () => ScriptConverter;
  /** Bounded waits (tests shorten them). */
  cleanupWaitMs?: number;
  microphoneWaitMs?: number;
}

const MODEL_ERRORS = new Set(['model-evicted', 'model-missing', 'model-corrupt']);

/** Native work (transcription, engine release, microphone release) still settling from closed voice flows, app-wide. */
let pendingTeardown: Promise<void> = Promise.resolve();

/** Resolves true when every closed voice flow has finished its native cleanup, false after `timeoutMs`. */
export function voiceTeardownSettled(timeoutMs = CLEANUP_WAIT_MS): Promise<boolean> {
  return settledWithin(pendingTeardown, timeoutMs);
}

function settledWithin(p: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(false); } }, timeoutMs);
    p.then(() => undefined, () => undefined).then(() => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(true);
    });
  });
}

export class VoiceFlow {
  private readonly deps: VoiceFlowDeps;
  private readonly engine: SerialSpeechEngine;
  private readonly cleanupWaitMs: number;
  private readonly microphoneWaitMs: number;
  private view: VoiceView = { step: 'starting' };
  private session: RecordingSession | null = null;
  private unsubscribeSession: (() => void) | null = null;
  private unsubscribeSetup: (() => void) | null = null;
  /** The recording kept for (re)transcription until it is replaced or the flow closes. */
  private audio: RecordedAudio | null = null;
  private runId = 0;
  private stopCurrent: (() => Promise<void>) | null = null;
  /** Settles when the latest transcription run (load + native job + file release) is over. */
  private inflight: Promise<void> = Promise.resolve();
  private appActive = true;
  private pausedForBackground = false;
  /** The current run saw the app go to the background (its failure is treated as a pause). */
  private backgroundedDuringRun = false;
  /** The user (not the system) cancelled the microphone. */
  private userCancelled = false;
  /** What Retry on the busy view resumes. */
  private busyResume: 'open' | 'record' | 'transcribe' = 'open';
  private disposed = false;
  private listeners = new Set<(s: VoiceFlowSnapshot) => void>();

  constructor(deps: VoiceFlowDeps) {
    this.deps = deps;
    this.engine = serialEngine(deps.engine);
    this.cleanupWaitMs = deps.cleanupWaitMs ?? CLEANUP_WAIT_MS;
    this.microphoneWaitMs = deps.microphoneWaitMs ?? MICROPHONE_WAIT_MS;
  }

  snapshot(): VoiceFlowSnapshot {
    return { view: this.view, language: PRODUCTION_RECOGNITION.language, recordingMs: this.audio?.durationMs ?? 0 };
  }

  subscribe(listener: (s: VoiceFlowSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Entry point (Speak tapped): ready model → recording starts; otherwise the setup screen. */
  async open(): Promise<void> {
    if (this.disposed || this.view.step === 'closed') return;
    this.set({ step: 'starting' });
    // A previous voice session may still be releasing native resources: never start on top of it.
    if (!(await voiceTeardownSettled(this.cleanupWaitMs))) {
      this.busy('cleanup', 'open');
      return;
    }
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

  /** Busy view: try again (waits again; still bounded). */
  async retryBusy(): Promise<void> {
    if (this.view.step !== 'busy') return;
    if (this.busyResume === 'open') await this.open();
    else if (this.busyResume === 'transcribe') await this.transcribe();
    else await this.startRecording();
  }

  private busy(reason: BusyReason, resume: 'open' | 'record' | 'transcribe') {
    this.busyResume = resume;
    this.set({ step: 'busy', reason });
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

  /**
   * Starts recording (asks for microphone permission the first time). Never runs inference.
   * Waits (bounded) until this flow's earlier transcription, its WAV cleanup and any closed
   * flow's teardown have settled, and the microphone is free; otherwise shows the busy state.
   * A previous recording is kept until the new one replaces it.
   */
  async startRecording(): Promise<void> {
    if (this.disposed) return;
    const step = this.view.step;
    if (step === 'recording' || step === 'transcribing' || step === 'closed') return;
    if (step === 'setup' && this.deps.setup.snapshot().kind !== 'ready') return;
    this.unsubscribeSetup?.();
    this.unsubscribeSetup = null;
    this.runId++; // any result still on its way belongs to the recording being replaced
    this.pausedForBackground = false;
    this.userCancelled = false;
    this.set({ step: 'starting' });
    const quiet = await settledWithin(
      Promise.all([this.inflight, pendingTeardown, this.engine.whenIdle()]),
      this.cleanupWaitMs,
    );
    if (this.disposed || this.view.step !== 'starting') return;
    if (!quiet) {
      this.busy('cleanup', 'record');
      return;
    }
    const free = await this.deps.whenMicrophoneFree(this.microphoneWaitMs);
    if (this.disposed || this.view.step !== 'starting') return;
    if (!free) {
      this.busy('microphone', 'record');
      return;
    }
    // The app may have gone to the background during the waits above: never start the microphone
    // there. The user starts it again from the interrupted screen; nothing restarts on its own.
    if (!this.appActive) {
      this.set({ step: 'interrupted' });
      return;
    }
    const session = this.ensureSession();
    const started = await session.start();
    if (this.disposed) return;
    if (!started && this.view.step === 'starting') {
      const snap = session.snapshot();
      if (snap.state === 'failed' && snap.error) this.set({ step: 'mic-error', error: snap.error, permission: snap.permission });
      else this.busy('microphone', 'record'); // another session held the microphone after all
    }
  }

  /** Finish Recording: stops the microphone; transcription starts automatically. */
  finishRecording(): void {
    if (this.view.step === 'recording' && this.view.rec.state === 'recording') void this.session?.stop('user');
  }

  /** Cancel while recording: closes at once (discarding everything); the microphone is released in the background. */
  cancelRecording(): void {
    this.discard();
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
      case 'stopping': {
        // Timer ticks that change nothing visible (same state, no new audio, same second) are skipped.
        const prev = this.view.step === 'recording' ? this.view.rec : null;
        if (prev && prev.state === rec.state && prev.capturedMs === rec.capturedMs
          && Math.floor(prev.elapsedMs / 1000) === Math.floor(rec.elapsedMs / 1000)) return;
        this.set({ step: 'recording', rec });
        return;
      }
      case 'recorded':
        if (rec.result) {
          this.audio = rec.result; // replaces any previous recording
          queueMicrotask(() => this.session?.discard()); // one copy of the audio, here
          void this.transcribe();
        }
        return;
      case 'failed':
        if (rec.error) this.set({ step: 'mic-error', error: rec.error, permission: rec.permission });
        return;
      case 'cancelled':
        // Not the user: the app left the screen while the microphone was starting.
        if (!this.userCancelled && this.view.step === 'recording') this.set({ step: 'interrupted' });
        return;
      default:
        return; // idle: after discard()
    }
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

  private isCurrent(id: number) {
    return id === this.runId && !this.disposed;
  }

  private async transcribe(): Promise<void> {
    const audio = this.audio;
    if (!audio || this.disposed) return;
    const id = ++this.runId;
    this.backgroundedDuringRun = false;
    this.set({ step: 'transcribing', phase: this.appActive ? 'loading' : 'paused' });
    // Never overlap the previous run or other queued engine work — but never wait without
    // feedback either: after a bounded wait, show the busy state (Retry resumes from here).
    const quiet = await settledWithin(Promise.all([this.inflight, this.engine.whenIdle()]), this.cleanupWaitMs);
    if (!this.isCurrent(id)) return;
    if (!quiet) {
      this.busy('transcription', 'transcribe');
      return;
    }
    if (!this.appActive) {
      // Never start GPU work in the background; resume when the app is active again.
      this.pausedForBackground = true;
      this.set({ step: 'transcribing', phase: 'paused' });
      return;
    }
    let settle!: () => void;
    this.inflight = new Promise<void>((resolve) => { settle = resolve; });
    const { manager, store, modelId } = this.deps;
    const engine = this.engine;
    let fileName: string | null = null;
    try {
      const saved = store.save(audio.pcm, audio.format);
      fileName = saved.name;
      await engine.ensureLoaded(modelId, () => manager.prepareForLoad(modelId), true); // Metal, CPU fallback
      if (!this.isCurrent(id)) return;
      if (!this.appActive) {
        this.pausedForBackground = true;
        this.set({ step: 'transcribing', phase: 'paused' });
        return;
      }
      this.set({ step: 'transcribing', phase: 'transcribing' });
      const job = engine.transcribeFile(saved.uri, {
        language: PRODUCTION_RECOGNITION.language,
        threads: PRODUCTION_RECOGNITION.threads,
        // Re-checked when the job reaches the front of the engine queue, right before inference.
        beforeStart: () => this.isCurrent(id) && this.appActive,
      });
      this.stopCurrent = job.stop;
      const result = await job.promise; // the native job and its aborts have settled after this line
      if (this.stopCurrent === job.stop) this.stopCurrent = null;
      if (!this.isCurrent(id)) return;
      if (result.aborted) {
        if (this.pausedForBackground || !this.appActive) {
          this.pausedForBackground = true;
          this.set({ step: 'transcribing', phase: 'paused' });
        } else {
          this.set({ step: 'transcription-error', error: new VoiceError('transcription-failed', 'cancelled'), needsModel: false });
        }
        return;
      }
      // Presented once, before the editable review; later edits are never converted.
      const presented = presentTranscript(result.text, result.language, this.deps.scriptConverter);
      const text = cleanTranscript(presented.text);
      if (!hasMeaningfulText(text)) {
        this.set({ step: 'no-speech', silent: audio.silent });
        return;
      }
      this.set({
        step: 'review', text, rawText: result.text, silent: audio.silent,
        possibleHallucination: audio.silent || looksLikeHallucination(text),
        detectedLanguage: result.language,
        scriptConversion: presented.conversion,
      });
    } catch (e) {
      if (!this.isCurrent(id)) return;
      const error = toVoiceError(e, 'transcription-failed');
      if (this.backgroundedDuringRun || !this.appActive) {
        // GPU work interrupted by the background: reload the model next time and resume on return.
        void engine.release().catch(() => undefined);
        this.pausedForBackground = true;
        if (this.appActive) {
          this.pausedForBackground = false;
          void this.transcribe();
        } else {
          this.set({ step: 'transcribing', phase: 'paused' });
        }
        return;
      }
      const needsModel = MODEL_ERRORS.has(error.code);
      if (needsModel) this.deps.setup.markEvicted();
      this.set({ step: 'transcription-error', error, needsModel });
    } finally {
      this.stopCurrent = null;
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

  /** Transcribes the kept recording from setup (model ready again), an interruption or a microphone error. */
  transcribeKeptRecording(): void {
    const step = this.view.step;
    if (!this.audio) return;
    if (step === 'setup' && this.deps.setup.snapshot().kind !== 'ready') return;
    if (step !== 'setup' && step !== 'interrupted' && step !== 'mic-error') return;
    this.unsubscribeSetup?.();
    this.unsubscribeSetup = null;
    void this.transcribe();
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
   * Add to dream: closes the flow with the reviewed text and returns it — exactly once (null on
   * repeated taps, empty text or any other state).
   */
  confirm(): string | null {
    if (this.view.step !== 'review') return null;
    const text = this.view.text.trim();
    if (!text) return null;
    this.close('confirmed', text);
    return text;
  }

  /** Record again: starts a new recording; the previous one stays available until replaced. */
  async recordAgain(): Promise<void> {
    const step = this.view.step;
    if (step === 'recording' || step === 'transcribing' || step === 'closed' || step === 'starting') return;
    await this.startRecording();
  }

  /**
   * Discard / Cancel / Close: closes immediately (the dream text is never touched). The
   * microphone, any transcription and the model are released by `dispose()` in the background.
   */
  discard(): void {
    if (this.view.step === 'closed') return;
    this.userCancelled = true;
    this.runId++;
    const stop = this.stopCurrent;
    this.close('discarded');
    void this.session?.cancel();
    if (stop) void stop().catch(() => undefined);
  }

  // ---- lifecycle ----------------------------------------------------------------------------

  /** Pass React Native AppState changes. */
  handleAppState(state: string): void {
    const wasActive = this.appActive;
    // Only the background stops GPU work; "inactive" (permission prompt, Control Center, a banner) does not.
    this.appActive = state !== 'background';
    if (state === 'background' && this.view.step === 'transcribing' && this.view.phase !== 'paused') {
      this.backgroundedDuringRun = true;
      this.pausedForBackground = true;
      const stop = this.stopCurrent;
      this.set({ step: 'transcribing', phase: 'paused' });
      if (stop) void stop().catch(() => undefined); // the engine queue holds the next job until this abort ran
    }
    // A recording stops (keeping its audio) in the background; a starting microphone is cancelled.
    this.session?.handleAppState(state);
    // Only transcription resumes on return — the microphone never starts by itself.
    if (this.appActive && !wasActive && this.pausedForBackground && this.audio && !this.disposed) {
      this.pausedForBackground = false;
      void this.transcribe();
    }
  }

  /**
   * Releases everything (call when the sheet unmounts): stops the microphone and any
   * transcription, then — once native work has settled — releases the temporary file and the
   * model's memory. Reopening the flow waits for this (bounded, then a busy state).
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
    const engine = this.engine;
    const teardown = (async () => {
      if (stop) await stop().catch(() => undefined);
      await Promise.all([session?.dispose().catch(() => undefined), inflight.catch(() => undefined)]);
      await engine.release().catch(() => undefined); // queued after any job still running
    })();
    pendingTeardown = Promise.all([pendingTeardown, teardown]).then(() => undefined);
    this.listeners.clear();
    return teardown;
  }

  private close(reason: 'confirmed' | 'discarded', text?: string) {
    this.audio = null;
    this.set(text === undefined ? { step: 'closed', reason } : { step: 'closed', reason, text });
  }

  private set(view: VoiceView) {
    if (this.view.step === 'closed') return; // closed is final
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
