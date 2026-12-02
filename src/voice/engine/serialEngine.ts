/**
 * Serializes every native speech-engine operation (load, transcription, release, benchmark) on
 * one queue, so they can never overlap — across voice sheets, the Voice Lab and late callbacks.
 *
 * Why: whisper.rn 0.7.4's `whisperAbortTranscribe` aborts whichever job is *currently active* on
 * the context (not only the job it was called for), and it runs on whisper.rn's thread pool, so it
 * can execute later than requested. If the next transcription started before an earlier abort
 * had run, that abort would kill the new job. Here a transcription's queue slot is held until
 * the native job has settled *and* every abort requested for it has completed; a stop requested
 * after the job finished is ignored; a job stopped before it started never reaches native code.
 */
import type { BenchmarkResult, EngineLoadInfo, SpeechEngine, TranscribeFileOptions, TranscriptionResult } from './types';

export interface SerialTranscribeOptions extends TranscribeFileOptions {
  /**
   * Checked when the job reaches the front of the queue, immediately before native inference
   * starts. Returning false skips the job (it resolves as aborted). Use it to re-check app state.
   */
  beforeStart?: () => boolean;
}

const abortedResult = (language: string): TranscriptionResult => ({ text: '', language, segments: [], elapsedMs: 0, aborted: true });

export class SerialSpeechEngine implements SpeechEngine {
  readonly inner: SpeechEngine;
  private tail: Promise<void> = Promise.resolve();
  private pending = 0;
  private idleWaiters: (() => void)[] = [];

  constructor(inner: SpeechEngine) {
    this.inner = inner;
  }

  get name() { return this.inner.name; }
  get version() { return this.inner.version; }
  isAvailable() { return this.inner.isAvailable(); }
  isLoaded() { return this.inner.isLoaded(); }
  loadedModelId() { return this.inner.loadedModelId(); }

  /** Operations queued or running (including aborts still settling). */
  get queued(): number {
    return this.pending;
  }

  /** Resolves when nothing is queued or running. */
  whenIdle(): Promise<void> {
    if (this.pending === 0) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    this.pending++;
    const run = this.tail.then(op);
    this.tail = run.then(() => undefined, () => undefined).then(() => {
      this.pending--;
      if (this.pending === 0) for (const w of this.idleWaiters.splice(0)) w();
    });
    return run;
  }

  load(options: { modelId: string; modelUri: string; useGpu: boolean }): Promise<EngineLoadInfo> {
    return this.enqueue(() => this.inner.load(options));
  }

  /**
   * Loads `modelId` unless it is already the loaded model, as one queued step. `resolveUri` is
   * called inside the step (re-check the model on disk right before loading). Resolves null when
   * the model was already loaded.
   */
  ensureLoaded(modelId: string, resolveUri: () => string, useGpu: boolean): Promise<EngineLoadInfo | null> {
    return this.enqueue(async () => {
      if (this.inner.isLoaded() && this.inner.loadedModelId() === modelId) return null;
      await this.inner.release();
      return this.inner.load({ modelId, modelUri: resolveUri(), useGpu });
    });
  }

  release(): Promise<void> {
    return this.enqueue(() => this.inner.release());
  }

  bench(threads: number): Promise<BenchmarkResult> {
    return this.enqueue(() => this.inner.bench(threads));
  }

  transcribeFile(audioUri: string, options: SerialTranscribeOptions): { stop(): Promise<void>; promise: Promise<TranscriptionResult> } {
    let stopped = false;
    let finished = false;
    let job: { stop(): Promise<void>; promise: Promise<TranscriptionResult> } | null = null;
    const aborts: Promise<void>[] = [];
    const { beforeStart, ...nativeOptions } = options;

    const promise = this.enqueue(async () => {
      if (stopped || (beforeStart && !beforeStart())) {
        finished = true;
        return abortedResult(options.language);
      }
      job = this.inner.transcribeFile(audioUri, nativeOptions);
      try {
        return await job.promise;
      } finally {
        finished = true;
        // Hold the queue until every abort requested for this job has run natively.
        await Promise.all(aborts.map((p) => p.catch(() => undefined)));
      }
    });

    return {
      promise,
      stop: async () => {
        stopped = true;
        if (!job || finished) return; // not started (skipped when its turn comes) or already over
        const abort = job.stop();
        aborts.push(abort);
        await abort.catch(() => undefined);
      },
    };
  }
}

const registry = new WeakMap<SpeechEngine, SerialSpeechEngine>();

/** The one serial queue for an engine (the same wrapper every time, so all callers share it). */
export function serialEngine(engine: SpeechEngine): SerialSpeechEngine {
  if (engine instanceof SerialSpeechEngine) return engine;
  let serial = registry.get(engine);
  if (!serial) {
    serial = new SerialSpeechEngine(engine);
    registry.set(engine, serial);
  }
  return serial;
}
