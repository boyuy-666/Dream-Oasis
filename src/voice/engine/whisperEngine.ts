import { TurboModuleRegistry } from 'react-native';
// whisper.rn's package.json exports only sub-paths, and TypeScript's react-native condition would
// type-check its raw source, which does not compile under this project's strict settings. So the
// types come from the package's own published declarations (type-only, erased at build time) and
// the runtime module is loaded through the export Metro resolves (`whisper.rn/index` -> src/index.ts).
import type * as WhisperRn from '../../../node_modules/whisper.rn/lib/typescript/index';

import { toVoiceError, VoiceError } from '../errors';
import { BenchmarkResult, EngineLoadInfo, isLocalFileUri, SpeechEngine, TranscribeFileOptions, TranscriptionResult } from './types';

type WhisperContext = WhisperRn.WhisperContext;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { initWhisper, libVersion } = require('whisper.rn/index') as typeof WhisperRn;

const now = () => Date.now();

/**
 * `SpeechEngine` backed by whisper.rn (whisper.cpp). Everything runs on the device: models and
 * audio are only accepted as local files, so nothing is fetched or uploaded during inference.
 * One job (load, transcription or benchmark) runs at a time.
 */
export class WhisperEngine implements SpeechEngine {
  readonly name = 'whisper.rn';
  readonly version: string | null = typeof libVersion === 'string' ? libVersion : null;
  private context: WhisperContext | null = null;
  private modelId: string | null = null;
  private busy = false;

  isAvailable(): boolean {
    try {
      return TurboModuleRegistry.get('RNWhisper') != null;
    } catch {
      return false;
    }
  }

  isLoaded(): boolean {
    return this.context !== null;
  }

  loadedModelId(): string | null {
    return this.modelId;
  }

  private begin() {
    if (!this.isAvailable()) throw new VoiceError('engine-unavailable');
    if (this.busy) throw new VoiceError('engine-busy');
    this.busy = true;
  }

  async load({ modelId, modelUri, useGpu }: { modelId: string; modelUri: string; useGpu: boolean }): Promise<EngineLoadInfo> {
    if (!isLocalFileUri(modelUri)) throw new VoiceError('model-not-local', modelUri.split(':')[0]);
    this.begin();
    try {
      await this.releaseContext();
      const started = now();
      const context = await initWhisper({ filePath: modelUri, useGpu, useCoreMLIos: false });
      const loadMs = now() - started;
      this.context = context;
      this.modelId = modelId;
      return { modelId, gpu: context.gpu, gpuUnavailableReason: context.gpu ? null : context.reasonNoGPU || null, loadMs };
    } catch (e) {
      throw toVoiceError(e, 'engine-init-failed');
    } finally {
      this.busy = false;
    }
  }

  async release(): Promise<void> {
    if (this.busy) throw new VoiceError('engine-busy');
    await this.releaseContext();
  }

  private async releaseContext() {
    const ctx = this.context;
    this.context = null;
    this.modelId = null;
    if (ctx) await ctx.release();
  }

  transcribeFile(audioUri: string, { language, threads }: TranscribeFileOptions): { stop(): Promise<void>; promise: Promise<TranscriptionResult> } {
    if (!isLocalFileUri(audioUri)) throw new VoiceError('audio-not-local', audioUri.split(':')[0]);
    const ctx = this.context;
    if (!ctx) throw new VoiceError('engine-not-loaded');
    this.begin();
    const started = now();
    let job: ReturnType<WhisperContext['transcribe']>;
    try {
      // whisper.rn 0.7.4 keeps whisper.cpp's default language "en" when `language` is omitted, so
      // 'auto' must be passed explicitly to detect the spoken language. `translate: false` keeps
      // the transcript in the spoken language (never translated to English).
      job = ctx.transcribe(audioUri, threads ? { language, translate: false, maxThreads: threads } : { language, translate: false });
    } catch (e) {
      this.busy = false;
      throw toVoiceError(e, 'transcription-failed');
    }
    const promise = job.promise.then(
      (r) => ({
        text: r.result.trim(),
        language: r.language,
        segments: r.segments.map((s) => ({ text: s.text, startMs: s.t0 * 10, endMs: s.t1 * 10 })),
        elapsedMs: now() - started,
        aborted: r.isAborted,
      }),
      (e: unknown) => { throw toVoiceError(e, 'transcription-failed'); },
    ).finally(() => { this.busy = false; });
    return { stop: () => job.stop(), promise };
  }

  async bench(threads: number): Promise<BenchmarkResult> {
    const ctx = this.context;
    if (!ctx) throw new VoiceError('engine-not-loaded');
    this.begin();
    try {
      const r = await ctx.bench(threads);
      return { threads: r.nThreads, encodeMs: r.encodeMs, decodeMs: r.decodeMs, batchMs: r.batchMs, promptMs: r.promptMs, config: r.config };
    } catch (e) {
      throw toVoiceError(e, 'benchmark-failed');
    } finally {
      this.busy = false;
    }
  }
}
