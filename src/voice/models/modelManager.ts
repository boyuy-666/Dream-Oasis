import { toVoiceError, VoiceError } from '../errors';
import { getModelSpec, modelUrl, WHISPER_MODEL_REVISION, WhisperModelId, WhisperModelSpec } from './catalog';

/** The file operations the manager needs, all inside one models directory (names, not paths). */
export interface ModelFileSystem {
  ensureDir(): void;
  exists(name: string): boolean;
  /** Size in bytes, or null when the file does not exist. */
  size(name: string): number | null;
  remove(name: string): void;
  /** Atomic rename inside the models directory, replacing `to` if present. */
  rename(from: string, to: string): Promise<void>;
  sha256(name: string): Promise<string>;
  readText(name: string): string | null;
  writeText(name: string, text: string): void;
  /** Free bytes on the device. */
  availableBytes(): number;
  /** Absolute `file://` URI of a file in the models directory. */
  uri(name: string): string;
  /** Downloads `url` into `name`; the promise rejects on failure or cancel. */
  download(url: string, name: string, onProgress: (written: number, total: number) => void): { promise: Promise<void>; cancel(): void };
}

export const MANIFEST_FILE = 'models.json';
/** Plain file names only, so no operation can reach outside the voice-models directory. */
export const isSafeModelFileName = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes('..');
export const partName = (spec: WhisperModelSpec) => `${spec.fileName}.part`;
/** Space kept free beyond the model itself. */
export const requiredFreeBytes = (bytes: number) => bytes + Math.max(64 * 1024 * 1024, Math.ceil(bytes * 0.1));

interface ManifestEntry { fileName: string; bytes: number; sha256: string; revision: string; verifiedAt: string }
type Manifest = Partial<Record<WhisperModelId, ManifestEntry>>;

/** Reads the manifest; anything malformed counts as "nothing verified" (never as verified). */
export function parseManifest(text: string | null): Manifest {
  if (!text) return {};
  try {
    const raw = JSON.parse(text) as { version?: unknown; models?: unknown };
    if (raw?.version !== 1 || !raw.models || typeof raw.models !== 'object') return {};
    const out: Manifest = {};
    for (const [id, e] of Object.entries(raw.models as Record<string, Partial<ManifestEntry>>)) {
      if (typeof e?.fileName === 'string' && typeof e.bytes === 'number' && typeof e.sha256 === 'string'
        && typeof e.revision === 'string' && typeof e.verifiedAt === 'string') {
        out[id as WhisperModelId] = { fileName: e.fileName, bytes: e.bytes, sha256: e.sha256, revision: e.revision, verifiedAt: e.verifiedAt };
      }
    }
    return out;
  } catch {
    return {};
  }
}
const serializeManifest = (m: Manifest) => JSON.stringify({ version: 1, models: m });

export type ModelStatus =
  | { state: 'not-downloaded' }
  | { state: 'downloading'; bytesWritten: number; totalBytes: number }
  | { state: 'verifying' }
  | { state: 'ready'; uri: string; bytes: number; sha256: string; revision: string; verifiedAt: string }
  /** The model was verified before, but its file is gone (iOS purged the cache): download again. */
  | { state: 'evicted' }
  /** A file is present but cannot be trusted (wrong size, never verified, or from another revision). */
  | { state: 'untrusted'; reason: 'size' | 'unverified' | 'revision' };

interface ActiveDownload { cancel(): void; cancelTransfer(): void; cancelled: boolean; status: ModelStatus }

/**
 * Downloads, verifies, stores and deletes Whisper models. A model is `ready` only when its file
 * has the exact catalog size and a manifest entry recording that its SHA-256 matched the catalog.
 * Downloads go to `<file>.part` and are renamed into place only after both checks pass, so a
 * partial or corrupt file can never be loaded.
 *
 * Models live in the app cache, which iOS may purge at any time (whole files, the manifest, or
 * the folder). Nothing is trusted from memory: every status read and every `prepareForLoad()`
 * re-reads the disk, and a purged model reports `evicted` so the UI can offer a re-download.
 */
export class ModelManager {
  private active = new Map<WhisperModelId, ActiveDownload>();
  private watchers = new Set<(id: WhisperModelId, status: ModelStatus | null) => void>();

  /**
   * Follows every download, whoever started it: called with each status change, and with
   * `null` when a download has ended (success, failure or cancel). Returns an unsubscribe function.
   */
  watch(listener: (id: WhisperModelId, status: ModelStatus | null) => void): () => void {
    this.watchers.add(listener);
    return () => { this.watchers.delete(listener); };
  }

  private notify(id: WhisperModelId, status: ModelStatus | null) {
    for (const w of this.watchers) {
      try { w(id, status); } catch { /* observers never break a download */ }
    }
  }

  constructor(private readonly fs: ModelFileSystem, private readonly now: () => Date = () => new Date()) {}

  private manifest(): Manifest {
    return parseManifest(this.fs.readText(MANIFEST_FILE));
  }

  private saveManifest(m: Manifest) {
    this.fs.writeText(MANIFEST_FILE, serializeManifest(m));
  }

  status(id: WhisperModelId): ModelStatus {
    const active = this.active.get(id);
    return active ? active.status : this.storedStatus(id);
  }

  /** What is installed on disk, ignoring any download in progress. */
  private storedStatus(id: WhisperModelId): ModelStatus {
    const spec = getModelSpec(id);
    try {
      const size = this.fs.size(spec.fileName);
      if (size === null) return this.manifest()[id] ? { state: 'evicted' } : { state: 'not-downloaded' };
      if (size !== spec.bytes) return { state: 'untrusted', reason: 'size' };
      const entry = this.manifest()[id];
      if (!entry || entry.sha256 !== spec.sha256 || entry.bytes !== spec.bytes || entry.fileName !== spec.fileName) {
        return { state: 'untrusted', reason: 'unverified' };
      }
      if (entry.revision !== WHISPER_MODEL_REVISION) return { state: 'untrusted', reason: 'revision' };
      return { state: 'ready', uri: this.fs.uri(spec.fileName), bytes: size, sha256: entry.sha256, revision: entry.revision, verifiedAt: entry.verifiedAt };
    } catch (e) {
      throw toVoiceError(e, 'storage-error');
    }
  }

  isDownloading(id: WhisperModelId): boolean {
    return this.active.has(id);
  }

  /**
   * Brings disk and records back in line (safe to call any time no download is running):
   * removes a leftover `.part` from an interrupted download, and drops the record of a model
   * whose file iOS purged. Returns what it changed. Never touches other files.
   */
  reconcile(id: WhisperModelId): { removedPartial: boolean; droppedStaleRecord: boolean } {
    const result = { removedPartial: false, droppedStaleRecord: false };
    if (this.active.has(id)) return result;
    const spec = getModelSpec(id);
    try {
      if (this.fs.exists(partName(spec))) {
        this.fs.remove(partName(spec));
        result.removedPartial = true;
      }
      if (this.fs.size(spec.fileName) === null && this.manifest()[id]) {
        this.forget(id);
        result.droppedStaleRecord = true;
      }
    } catch (e) {
      throw toVoiceError(e, 'storage-error');
    }
    return result;
  }

  availableBytes(): number {
    return this.fs.availableBytes();
  }

  /**
   * Downloads and verifies a model. Resolves with the ready status; rejects with a VoiceError
   * (cancelled, failed, size/checksum mismatch, insufficient storage). On any failure the
   * partial file is removed and no manifest entry is written.
   */
  download(id: WhisperModelId, onStatus?: (s: ModelStatus) => void): { promise: Promise<Extract<ModelStatus, { state: 'ready' }>>; cancel(): void } {
    const spec = getModelSpec(id);
    if (this.active.has(id)) throw new VoiceError('download-in-progress', spec.id);
    const current = this.status(id);
    if (current.state === 'ready') return { promise: Promise.resolve(current), cancel: () => {} };

    const run: ActiveDownload = {
      cancelled: false,
      cancelTransfer: () => {},
      cancel: () => {
        if (run.cancelled) return;
        run.cancelled = true;
        run.cancelTransfer();
      },
      status: { state: 'downloading', bytesWritten: 0, totalBytes: spec.bytes },
    };
    this.active.set(id, run);
    const emit = (s: ModelStatus) => { run.status = s; onStatus?.(s); this.notify(id, s); };
    const part = partName(spec);
    const removePart = () => { try { this.fs.remove(part); } catch { /* best effort */ } };

    const promise = (async () => {
      try {
        this.fs.ensureDir();
        removePart(); // never append to an unknown partial file
        if (current.state === 'untrusted' || current.state === 'evicted') {
          if (this.fs.exists(spec.fileName)) this.fs.remove(spec.fileName);
          this.forget(id);
        }
        const free = this.fs.availableBytes();
        if (free < requiredFreeBytes(spec.bytes)) {
          throw new VoiceError('insufficient-storage', `${free} bytes free, ${requiredFreeBytes(spec.bytes)} needed`);
        }
        emit({ state: 'downloading', bytesWritten: 0, totalBytes: spec.bytes });
        const transfer = this.fs.download(modelUrl(spec), part, (written, total) => {
          emit({ state: 'downloading', bytesWritten: written, totalBytes: total > 0 ? total : spec.bytes });
        });
        run.cancelTransfer = transfer.cancel;
        if (run.cancelled) transfer.cancel();
        try {
          await transfer.promise;
        } catch (e) {
          throw run.cancelled ? new VoiceError('download-cancelled') : toVoiceError(e, 'download-failed');
        }
        if (run.cancelled) throw new VoiceError('download-cancelled');

        emit({ state: 'verifying' });
        const size = this.fs.size(part);
        if (size !== spec.bytes) throw new VoiceError('size-mismatch', `expected ${spec.bytes} bytes, got ${size ?? 'none'}`);
        const sha = await this.fs.sha256(part);
        if (run.cancelled) throw new VoiceError('download-cancelled');
        if (sha.toLowerCase() !== spec.sha256) throw new VoiceError('checksum-mismatch', `expected ${spec.sha256}, got ${sha}`);

        await this.fs.rename(part, spec.fileName);
        this.fs.ensureDir(); // the cache folder may have been purged meanwhile
        const manifest = this.manifest();
        manifest[id] = { fileName: spec.fileName, bytes: spec.bytes, sha256: spec.sha256, revision: WHISPER_MODEL_REVISION, verifiedAt: this.now().toISOString() };
        this.saveManifest(manifest);
        const ready = this.storedStatus(id);
        if (ready.state !== 'ready') throw new VoiceError('storage-error', `model not ready after install (${ready.state})`);
        return ready;
      } catch (e) {
        removePart();
        throw toVoiceError(e, 'download-failed');
      } finally {
        this.active.delete(id);
        this.notify(id, null);
      }
    })();

    return { promise, cancel: run.cancel };
  }

  /** Re-hashes an installed model. A mismatch deletes the file and throws `model-corrupt`. */
  async verify(id: WhisperModelId): Promise<Extract<ModelStatus, { state: 'ready' }>> {
    const spec = getModelSpec(id);
    if (this.active.has(id)) throw new VoiceError('download-in-progress', spec.id);
    const size = this.fs.size(spec.fileName);
    if (size === null) {
      if (this.manifest()[id]) {
        this.forget(id);
        throw new VoiceError('model-evicted', spec.id);
      }
      throw new VoiceError('model-missing', spec.id);
    }
    const sha = size === spec.bytes ? await this.fs.sha256(spec.fileName) : null;
    if (sha === null || sha.toLowerCase() !== spec.sha256) {
      this.fs.remove(spec.fileName);
      this.forget(id);
      throw new VoiceError('model-corrupt', sha === null ? `size ${size}` : `sha256 ${sha}`);
    }
    this.fs.ensureDir();
    const manifest = this.manifest();
    manifest[id] = { fileName: spec.fileName, bytes: spec.bytes, sha256: spec.sha256, revision: WHISPER_MODEL_REVISION, verifiedAt: this.now().toISOString() };
    this.saveManifest(manifest);
    const ready = this.storedStatus(id);
    if (ready.state !== 'ready') throw new VoiceError('storage-error', ready.state);
    return ready;
  }

  /** Cancels any download and removes the model, its partial file and its manifest entry. */
  remove(id: WhisperModelId): void {
    const spec = getModelSpec(id);
    this.active.get(id)?.cancel();
    try {
      if (this.fs.exists(spec.fileName)) this.fs.remove(spec.fileName);
      if (this.fs.exists(partName(spec))) this.fs.remove(partName(spec));
      this.forget(id);
    } catch (e) {
      throw toVoiceError(e, 'storage-error');
    }
  }

  /**
   * Call immediately before every model initialization. Re-reads the disk (never a remembered
   * status) and returns the verified local `file://` URI, or throws:
   * `model-evicted` (iOS purged it; its stale record is dropped), `model-missing`,
   * `model-corrupt` (present but untrusted) or `download-in-progress`.
   */
  prepareForLoad(id: WhisperModelId): string {
    if (this.active.has(id)) throw new VoiceError('download-in-progress', id);
    const s = this.storedStatus(id);
    if (s.state === 'ready') return s.uri;
    if (s.state === 'evicted') {
      this.forget(id);
      throw new VoiceError('model-evicted', id);
    }
    if (s.state === 'untrusted') throw new VoiceError('model-corrupt', s.reason);
    throw new VoiceError('model-missing', id);
  }

  private forget(id: WhisperModelId) {
    const manifest = this.manifest();
    if (!manifest[id]) return;
    delete manifest[id];
    if (Object.keys(manifest).length === 0) {
      if (this.fs.exists(MANIFEST_FILE)) this.fs.remove(MANIFEST_FILE);
    } else {
      this.saveManifest(manifest);
    }
  }
}
