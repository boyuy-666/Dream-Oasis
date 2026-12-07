/**
 * First-use setup of the production voice model (Whisper Small Q5_1): checks whether the
 * verified model is on this iPhone, and downloads it only after the user confirms. App-wide (one
 * instance via `getModelSetup()`), so a download keeps running when the voice sheet is closed and
 * shows its real progress when it is opened again. Reuses ModelManager for the pinned URL,
 * free-space check, `.part` download, size + SHA-256 verification and cache eviction handling.
 */
import { toVoiceError, VoiceError } from '../errors';
import { getModelSpec, WhisperModelId } from '../models/catalog';
import type { ModelManager, ModelStatus } from '../models/modelManager';

export type SetupReason = 'missing' | 'evicted' | 'damaged';

export type ModelSetupState =
  | { kind: 'checking' }
  | { kind: 'ready' }
  /** The model is not usable; the user is asked before anything is downloaded. */
  | { kind: 'needs-download'; reason: SetupReason }
  | { kind: 'downloading'; bytesWritten: number; totalBytes: number }
  | { kind: 'verifying' }
  | { kind: 'failed'; error: VoiceError; reason: SetupReason };

export type SetupManager = Pick<ModelManager, 'status' | 'download' | 'verify' | 'reconcile' | 'availableBytes' | 'isDownloading'> & Partial<Pick<ModelManager, 'watch'>>;

export class ModelSetup {
  readonly modelId: WhisperModelId;
  readonly bytes: number;
  private readonly manager: SetupManager;
  private state: ModelSetupState = { kind: 'checking' };
  private job: { cancel(): void } | null = null;
  private verifying = false;
  /** True while our own `manager.download()` call is starting (its first events are ours, not foreign). */
  private starting = false;
  private lastReason: SetupReason = 'missing';
  private listeners = new Set<(s: ModelSetupState) => void>();

  constructor(manager: SetupManager, modelId: WhisperModelId) {
    this.manager = manager;
    this.modelId = modelId;
    this.bytes = getModelSpec(modelId).bytes;
    // Mirror a download of this model started elsewhere (another ModelSetup or a direct
    // ModelManager call): show its real progress, and re-check the disk when it ends.
    manager.watch?.((id, status) => {
      if (id !== this.modelId || this.job || this.verifying || this.starting) return;
      if (status === null) void this.check();
      else if (status.state === 'downloading') this.set({ kind: 'downloading', bytesWritten: status.bytesWritten, totalBytes: status.totalBytes });
      else if (status.state === 'verifying') this.set({ kind: 'verifying' });
    });
  }

  snapshot(): ModelSetupState {
    return this.state;
  }

  subscribe(listener: (s: ModelSetupState) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Free space right now (null when it cannot be read). */
  freeBytes(): number | null {
    try {
      return this.manager.availableBytes();
    } catch {
      return null;
    }
  }

  /**
   * Re-reads the model's state from disk (never a remembered status). A file that is complete
   * but whose record was purged is re-verified (SHA-256) instead of downloaded again.
   */
  async check(): Promise<ModelSetupState> {
    if (this.job || this.verifying) return this.state; // a download or verification is already running
    if (this.manager.isDownloading(this.modelId)) {
      // Started elsewhere: report it, without a second download.
      const s = this.manager.status(this.modelId);
      this.set(s.state === 'downloading' ? { kind: 'downloading', bytesWritten: s.bytesWritten, totalBytes: s.totalBytes } : { kind: 'verifying' });
      return this.state;
    }
    let status: ModelStatus;
    try {
      // Read before reconciling: reconcile drops a purged model's record, which is how eviction is seen.
      const before = this.manager.status(this.modelId);
      this.manager.reconcile(this.modelId); // drops a leftover .part and a purged model's record
      status = before.state === 'evicted' ? before : this.manager.status(this.modelId);
    } catch (e) {
      return this.set({ kind: 'failed', error: toVoiceError(e, 'storage-error'), reason: this.lastReason });
    }
    switch (status.state) {
      case 'ready':
        return this.set({ kind: 'ready' });
      case 'untrusted':
        if (status.reason === 'unverified') return this.reverify();
        return this.needs('damaged');
      case 'evicted':
        return this.needs('evicted');
      default:
        return this.needs(this.lastReason === 'evicted' ? 'evicted' : 'missing');
    }
  }

  /** Starts the download (after the user confirmed). No-op while one is running or the model is ready. */
  startDownload(): void {
    if (this.job || this.verifying || this.state.kind === 'ready') return;
    if (this.manager.isDownloading(this.modelId)) return; // started elsewhere: mirrored via watch()
    let job: ReturnType<SetupManager['download']>;
    this.starting = true;
    try {
      job = this.manager.download(this.modelId, (s) => {
        if (this.job !== job) return;
        if (s.state === 'downloading') this.set({ kind: 'downloading', bytesWritten: s.bytesWritten, totalBytes: s.totalBytes });
        else if (s.state === 'verifying') this.set({ kind: 'verifying' });
      });
    } catch (e) {
      this.starting = false;
      this.set({ kind: 'failed', error: toVoiceError(e, 'download-failed'), reason: this.lastReason });
      return;
    }
    this.job = job;
    this.starting = false;
    this.set({ kind: 'downloading', bytesWritten: 0, totalBytes: this.bytes });
    job.promise.then(
      () => {
        if (this.job !== job) return;
        this.job = null;
        this.lastReason = 'missing';
        this.set({ kind: 'ready' });
      },
      (e: unknown) => {
        if (this.job !== job) return;
        this.job = null;
        const error = toVoiceError(e, 'download-failed');
        this.set(error.code === 'download-cancelled' ? { kind: 'needs-download', reason: this.lastReason } : { kind: 'failed', error, reason: this.lastReason });
      },
    );
  }

  /** Cancels a running download; the partial file is removed by the manager. */
  cancelDownload(): void {
    this.job?.cancel();
  }

  /** Call when a load reports the model is gone (iOS purged it after the check). */
  markEvicted(): void {
    if (this.job || this.verifying) return;
    this.lastReason = 'evicted';
    this.set({ kind: 'needs-download', reason: 'evicted' });
  }

  private needs(reason: SetupReason): ModelSetupState {
    this.lastReason = reason;
    return this.set({ kind: 'needs-download', reason });
  }

  private async reverify(): Promise<ModelSetupState> {
    this.verifying = true;
    this.set({ kind: 'verifying' });
    try {
      await this.manager.verify(this.modelId);
      this.verifying = false;
      return this.set({ kind: 'ready' });
    } catch {
      this.verifying = false;
      return this.needs('damaged'); // the manager removed the damaged file
    }
  }

  private set(state: ModelSetupState): ModelSetupState {
    this.state = state;
    for (const l of this.listeners) {
      try { l(state); } catch { /* UI listeners never break setup */ }
    }
    return state;
  }
}
