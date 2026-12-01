/**
 * Runs one recording through one or more models, one at a time, with the same language and
 * thread settings. Before each model is loaded the previous one is released, so two Whisper
 * contexts are never in memory together. Load time and transcription time are measured and
 * reported separately. Pure orchestration over the `SpeechEngine` interface (unit-tested in Node).
 */
import { toVoiceError, VoiceError } from '../errors';
import type { EngineLoadInfo, SpeechEngine, SpeechLanguage, TranscriptionResult } from '../engine/types';
import type { WhisperModelId } from '../models/catalog';
import { realTimeFactor } from '../audio/pcm';
import { errorRateFor, ErrorRateResult } from './errorRate';

/** Initial thread count for Voice Lab tests: the device benchmark showed no gain beyond 2; not a proven optimum. */
export const LAB_TRANSCRIBE_THREADS = 2;

export interface TranscriptionRequest {
  audioUri: string;
  /** Duration of the audio in milliseconds (for the real-time factor). */
  audioDurationMs: number;
  language: SpeechLanguage;
  threads: number;
  useGpu: boolean;
  modelIds: readonly WhisperModelId[];
  /** Optional reference text; a score is only computed when it has content. */
  reference?: string;
  /**
   * Keep a model that is already loaded instead of reloading it (single transcriptions).
   * Comparisons pass false so every model's load is measured the same way.
   */
  reuseLoaded: boolean;
  /** Release the engine when the run ends (comparisons). */
  releaseAfter: boolean;
}

export type RunPhase = 'releasing' | 'preparing' | 'loading' | 'transcribing';

export interface ModelRun {
  modelId: WhisperModelId;
  status: 'done' | 'failed' | 'cancelled';
  /** Null when an already loaded model was reused, or the run stopped before loading. */
  load: EngineLoadInfo | null;
  transcription: TranscriptionResult | null;
  realTimeFactor: number | null;
  score: ErrorRateResult | null;
  error: VoiceError | null;
  threads: number;
  language: SpeechLanguage;
}

export interface RunDeps {
  engine: SpeechEngine;
  /** Re-checks the model on disk and returns its local URI (ModelManager.prepareForLoad). */
  prepareModel(id: WhisperModelId): Promise<string>;
}

export interface RunCallbacks {
  onPhase?(modelId: WhisperModelId, phase: RunPhase): void;
  onRun?(run: ModelRun): void;
}

export function runTranscriptions(deps: RunDeps, req: TranscriptionRequest, callbacks: RunCallbacks = {}): {
  cancel(): Promise<void>;
  promise: Promise<ModelRun[]>;
} {
  let cancelled = false;
  let stopCurrent: (() => Promise<void>) | null = null;
  const { engine } = deps;

  const runOne = async (modelId: WhisperModelId): Promise<ModelRun> => {
    const run: ModelRun = { modelId, status: 'cancelled', load: null, transcription: null, realTimeFactor: null, score: null, error: null, threads: req.threads, language: req.language };
    if (cancelled) return run;
    try {
      const reuse = req.reuseLoaded && engine.isLoaded() && engine.loadedModelId() === modelId;
      if (!reuse) {
        callbacks.onPhase?.(modelId, 'releasing');
        await engine.release();
        if (cancelled) return run;
        callbacks.onPhase?.(modelId, 'preparing');
        const uri = await deps.prepareModel(modelId);
        if (cancelled) return run;
        callbacks.onPhase?.(modelId, 'loading');
        run.load = await engine.load({ modelId, modelUri: uri, useGpu: req.useGpu });
        if (cancelled) return run;
      }
      callbacks.onPhase?.(modelId, 'transcribing');
      const job = engine.transcribeFile(req.audioUri, { language: req.language, threads: req.threads });
      stopCurrent = job.stop;
      const result = await job.promise;
      stopCurrent = null;
      if (result.aborted || cancelled) return run;
      run.transcription = result;
      run.realTimeFactor = realTimeFactor(result.elapsedMs, req.audioDurationMs);
      run.score = req.reference ? errorRateFor(req.language, req.reference, result.text) : null;
      run.status = 'done';
      return run;
    } catch (e) {
      stopCurrent = null;
      if (cancelled) return run;
      run.status = 'failed';
      run.error = toVoiceError(e, 'transcription-failed');
      return run;
    }
  };

  const promise = (async () => {
    const runs: ModelRun[] = [];
    try {
      for (const id of req.modelIds) {
        const run = await runOne(id);
        runs.push(run);
        callbacks.onRun?.(run);
      }
    } finally {
      if (req.releaseAfter || cancelled) {
        try { await engine.release(); } catch { /* engine busy or gone; the next load releases it */ }
      }
    }
    return runs;
  })();

  return {
    async cancel() {
      cancelled = true;
      const stop = stopCurrent;
      if (stop) {
        try { await stop(); } catch { /* the job may already have finished */ }
      }
    },
    promise,
  };
}

/** Short summary of how two runs of the same audio differ (for the comparison table). */
export function compareRuns(a: ModelRun, b: ModelRun): { fasterModel: WhisperModelId | null; speedRatio: number | null; moreAccurateModel: WhisperModelId | null } {
  const ta = a.transcription?.elapsedMs;
  const tb = b.transcription?.elapsedMs;
  let fasterModel: WhisperModelId | null = null;
  let speedRatio: number | null = null;
  if (ta != null && tb != null && ta > 0 && tb > 0 && ta !== tb) {
    fasterModel = ta < tb ? a.modelId : b.modelId;
    speedRatio = Math.max(ta, tb) / Math.min(ta, tb);
  }
  let moreAccurateModel: WhisperModelId | null = null;
  if (a.score && b.score && a.score.rate !== b.score.rate) {
    moreAccurateModel = a.score.rate < b.score.rate ? a.modelId : b.modelId;
  }
  return { fasterModel, speedRatio, moreAccurateModel };
}
