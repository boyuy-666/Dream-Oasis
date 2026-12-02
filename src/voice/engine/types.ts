/**
 * Engine-neutral speech interface. The Voice Lab and (later) the recording UI depend only on
 * this, so the Whisper implementation can be replaced without touching them or dream storage.
 */
export type SpeechLanguage = 'en' | 'zh';
/**
 * Language passed to the recognizer. 'auto' lets Whisper detect the spoken language and
 * transcribe in it (production); a fixed language is used only by the development Voice Lab.
 */
export type RecognitionLanguage = SpeechLanguage | 'auto';
export const AUTO_DETECT: RecognitionLanguage = 'auto';

export interface EngineLoadInfo {
  modelId: string;
  /** Whether Metal GPU acceleration is actually in use after loading. */
  gpu: boolean;
  /** Why the GPU is not used, as reported by the engine (null when it is). */
  gpuUnavailableReason: string | null;
  /** Wall-clock time to load the model, in milliseconds (measured). */
  loadMs: number;
}

export interface TranscriptionSegment { text: string; startMs: number; endMs: number }

export interface TranscriptionResult {
  text: string;
  /** Language the engine reports for the audio (with 'auto': the detected language, e.g. "en", "zh"). */
  language: string;
  segments: TranscriptionSegment[];
  /** Wall-clock transcription time in milliseconds (measured). */
  elapsedMs: number;
  aborted: boolean;
}

export interface BenchmarkResult {
  threads: number;
  encodeMs: number;
  decodeMs: number;
  batchMs: number;
  promptMs: number;
  /** Engine build/config string as reported by the engine. */
  config: string;
}

export interface TranscribeFileOptions {
  language: RecognitionLanguage;
  threads?: number;
}

export interface SpeechEngine {
  readonly name: string;
  /** Engine library version (e.g. whisper.cpp), or null when unavailable. */
  readonly version: string | null;
  /** True when the native engine is compiled into this build. */
  isAvailable(): boolean;
  isLoaded(): boolean;
  loadedModelId(): string | null;
  /** Loads a model from a local file (`file://` URI or absolute path). Replaces any loaded model. */
  load(options: { modelId: string; modelUri: string; useGpu: boolean }): Promise<EngineLoadInfo>;
  release(): Promise<void>;
  /**
   * Transcribes a local audio file. Remote URLs are refused. `threads` is the CPU thread count
   * for inference; when omitted the engine's own default is used.
   */
  transcribeFile(audioUri: string, options: TranscribeFileOptions): { stop(): Promise<void>; promise: Promise<TranscriptionResult> };
  bench(threads: number): Promise<BenchmarkResult>;
}

/** True for local file locations only; anything with another scheme (http, https, data…) is refused. */
export function isLocalFileUri(uri: string): boolean {
  if (uri.startsWith('file://')) return uri.length > 'file://'.length;
  return uri.startsWith('/') && !uri.startsWith('//');
}
