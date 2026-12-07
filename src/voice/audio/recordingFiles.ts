/**
 * Temporary WAV files for transcription. Recordings live only in `Paths.cache/voice-recordings`
 * (iOS Library/Caches: never backed up, purgeable), never in Documents, AsyncStorage or the photo
 * library, and are never uploaded. The store only ever touches files whose names match its own
 * pattern inside that one directory, so model files, samples and user data cannot be deleted.
 */
import { VoiceError } from '../errors';
import { PcmFormat } from './pcm';
import { encodeWav, parseWav, WavInfo } from './wav';

export const RECORDINGS_DIR_NAME = 'voice-recordings';

/** `rec-<epoch ms>-<random>.wav` */
const RECORDING_NAME = /^rec-\d{13}-[a-z0-9]{8}\.wav$/;

export function isRecordingFileName(name: string): boolean {
  return RECORDING_NAME.test(name);
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A new unique-enough file name; `random` returns values in [0, 1). */
export function newRecordingFileName(nowMs: number, random: () => number = Math.random): string {
  let suffix = '';
  for (let i = 0; i < 8; i++) suffix += ALPHABET[Math.floor(random() * ALPHABET.length) % ALPHABET.length];
  return `rec-${String(Math.max(0, Math.floor(nowMs))).padStart(13, '0').slice(-13)}-${suffix}.wav`;
}

/** File operations, relative to the recordings directory. */
export interface RecordingFileSystem {
  ensureDir(): void;
  /** Names of the entries directly in the directory ([] when it does not exist). */
  list(): string[];
  exists(name: string): boolean;
  size(name: string): number | null;
  write(name: string, bytes: Uint8Array): void;
  read(name: string): Uint8Array;
  remove(name: string): void;
  uri(name: string): string;
}

export interface SavedRecording {
  name: string;
  uri: string;
  bytes: number;
  info: WavInfo;
}

/**
 * Owns the temporary recordings. A saved recording is "in use" until `release()` is called after
 * the native transcription that reads it has finished (its promise settled); `cleanup()` never
 * deletes an in-use file, so closing and re-opening the voice sheet during a transcription cannot
 * pull the file out from under whisper.rn. Use one shared instance (`getRecordingStore()`).
 */
export class RecordingStore {
  private readonly fs: RecordingFileSystem;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly inUse = new Set<string>();

  constructor(fs: RecordingFileSystem, now: () => number = Date.now, random: () => number = Math.random) {
    this.fs = fs;
    this.now = now;
    this.random = random;
  }

  /**
   * Writes PCM as a WAV file and reads its header back to confirm what is on disk. A failed or
   * mismatched write is removed and reported as `recording-file-failed`.
   */
  save(pcm: Uint8Array, format: PcmFormat): SavedRecording {
    const wav = encodeWav(pcm, format);
    parseWav(wav); // refuses empty or malformed audio before anything is written
    let name = newRecordingFileName(this.now(), this.random);
    for (let i = 0; i < 4 && this.fs.exists(name); i++) name = newRecordingFileName(this.now(), this.random);
    if (this.fs.exists(name)) throw new VoiceError('recording-file-failed', 'name collision');
    try {
      this.fs.ensureDir();
      this.fs.write(name, wav);
      const size = this.fs.size(name);
      if (size !== wav.byteLength) throw new VoiceError('recording-file-failed', `wrote ${size} of ${wav.byteLength} bytes`);
      const info = parseWav(this.fs.read(name));
      if (info.sampleRate !== format.sampleRate || info.channels !== format.channels) {
        throw new VoiceError('recording-file-failed', 'format changed on disk');
      }
      this.inUse.add(name);
      return { name, uri: this.fs.uri(name), bytes: size, info };
    } catch (e) {
      this.removeQuietly(name);
      if (e instanceof VoiceError && e.code === 'recording-file-failed') throw e;
      throw new VoiceError('recording-file-failed', e instanceof Error ? e.message : undefined);
    }
  }

  /** True while a saved recording has not been released (a transcription may be reading it). */
  isInUse(name: string): boolean {
    return this.inUse.has(name);
  }

  /**
   * Call once the transcription that reads `name` has completely finished: marks it free and
   * deletes it. Names that are not recordings are refused (nothing is deleted).
   */
  release(name: string): boolean {
    if (!isRecordingFileName(name)) throw new VoiceError('recording-file-failed', 'not a recording file name');
    this.inUse.delete(name);
    if (!this.fs.exists(name)) return false;
    this.fs.remove(name);
    return true;
  }

  /** Every recording currently on disk. */
  list(): string[] {
    try {
      return this.fs.list().filter(isRecordingFileName);
    } catch {
      return [];
    }
  }

  /**
   * Deletes leftover recordings (from a crash, a force-quit or an interrupted voice sheet),
   * except in-use files and the names in `keep`. Other files in the directory are left alone.
   * Returns the count removed.
   */
  cleanup(keep: Iterable<string> = []): number {
    const keepSet = new Set(keep);
    let removed = 0;
    for (const name of this.list()) {
      if (keepSet.has(name) || this.inUse.has(name)) continue;
      if (this.removeQuietly(name)) removed++;
    }
    return removed;
  }

  private removeQuietly(name: string): boolean {
    try {
      if (!isRecordingFileName(name) || !this.fs.exists(name)) return false;
      this.fs.remove(name);
      return true;
    } catch {
      return false;
    }
  }
}
