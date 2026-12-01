/**
 * One microphone recording, from permission to captured PCM, as a small state machine:
 *
 *   idle → requesting-permission → starting → recording → stopping → recorded
 *                    ↘ failed            ↘ failed      ↘ failed   ↘ failed (too short)
 *   any active state → cancelled (cancel(), dispose())
 *
 * Guarantees: one active recording per app (a second start is refused); at most `maxMs` of audio
 * (memory is bounded); the microphone is released on stop, cancel, failure and dispose; callbacks
 * from an earlier attempt (late chunks, a slow native start) are ignored through a generation
 * counter; a stream that stops delivering audio (call, Siri, route change) fails as interrupted
 * instead of hanging. Pure TypeScript with injected driver and clock, so it is unit-tested in Node.
 */
import { VoiceError, VoiceErrorCode } from '../errors';
import {
  AudioLevel,
  BoundedPcmBuffer,
  chunkMeterLevels,
  isSilent,
  LevelAccumulator,
  MAX_RECORDING_MS,
  measureLevel,
  meterPosition,
  MIN_RECORDING_MS,
  pcmDurationMs,
  PcmFormat,
  SILENT_LEVEL,
  TARGET_FORMAT,
} from './pcm';
import type { CaptureChunk, CaptureDriver, CaptureHandle, MicPermission } from './types';

export type RecordingState =
  | 'idle'
  | 'requesting-permission'
  | 'starting'
  | 'recording'
  | 'stopping'
  | 'recorded'
  | 'cancelled'
  | 'failed';

export type StopReason = 'user' | 'limit' | 'background';

const ACTIVE_STATES: readonly RecordingState[] = ['requesting-permission', 'starting', 'recording', 'stopping'];

export function isActiveRecordingState(state: RecordingState): boolean {
  return ACTIVE_STATES.includes(state);
}

export interface RecordedAudio {
  /** Little-endian signed 16-bit PCM in `format`. */
  pcm: Uint8Array;
  format: PcmFormat;
  /** Duration computed from the captured samples (authoritative). */
  durationMs: number;
  /** Wall-clock time between the microphone starting and stopping (diagnostic). */
  wallClockMs: number;
  /** Level of the whole recording. */
  level: AudioLevel;
  /** True when the peak level stayed below the silence threshold. */
  silent: boolean;
  stopReason: StopReason;
  /** Number of native buffers received. */
  chunks: number;
}

export interface RecordingSnapshot {
  state: RecordingState;
  permission: MicPermission | null;
  /** Audio captured so far, from sample count. */
  capturedMs: number;
  /** Wall-clock time since the microphone started. */
  elapsedMs: number;
  /** Diagnostic meter position for the latest buffer, 0…1. */
  meter: number;
  /** Peak of the latest buffer in dBFS. */
  peakDbfs: number;
  error: VoiceError | null;
  result: RecordedAudio | null;
  /** Recent meter positions (0…1), oldest first, one per ~25 ms of captured audio (waveform). */
  levels: number[];
}

/** Waveform history kept in snapshots: 64 windows ≈ 1.6 s of audio. */
export const LEVEL_HISTORY = 64;
const LEVEL_WINDOWS_PER_CHUNK = 4;

export interface RecordingClock {
  now(): number;
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface RecordingSessionOptions {
  format?: PcmFormat;
  maxMs?: number;
  minMs?: number;
  /** A running stream that delivers nothing for this long is treated as interrupted. */
  stallMs?: number;
  /** How long the first buffer may take after the microphone starts. */
  firstChunkMs?: number;
  /** Watchdog / timer update interval. */
  tickMs?: number;
  /**
   * How long the native microphone start may take. After that the attempt fails; the
   * microphone stays locked until the native start actually settles, and is then stopped.
   */
  startTimeoutMs?: number;
}

const systemClock: RecordingClock = {
  now: () => Date.now(),
  setInterval: (cb, ms) => setInterval(cb, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

/** The session currently holding the microphone, app-wide. */
let microphoneOwner: RecordingSession | null = null;
let freeWaiters: (() => void)[] = [];

function setMicrophoneOwner(owner: RecordingSession | null) {
  microphoneOwner = owner;
  if (owner === null && freeWaiters.length) {
    const waiters = freeWaiters;
    freeWaiters = [];
    for (const w of waiters) w();
  }
}

/** True while any session is requesting permission, starting, recording, stopping or still releasing. */
export function isMicrophoneBusy(): boolean {
  return microphoneOwner !== null;
}

/**
 * Resolves true once no session holds the microphone (for example after a previous recording's
 * native teardown), or false after `timeoutMs`.
 */
export function whenMicrophoneFree(timeoutMs: number): Promise<boolean> {
  if (microphoneOwner === null) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => finish(microphoneOwner === null), timeoutMs);
    function finish(free: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(free);
    }
    freeWaiters.push(() => finish(true));
  });
}

export class RecordingSession {
  private readonly driver: CaptureDriver;
  private readonly clock: RecordingClock;
  private readonly format: PcmFormat;
  private readonly maxMs: number;
  private readonly minMs: number;
  private readonly stallMs: number;
  private readonly firstChunkMs: number;
  private readonly tickMs: number;
  private readonly startTimeoutMs: number;

  private generation = 0;
  private state: RecordingState = 'idle';
  private permission: MicPermission | null = null;
  private error: VoiceError | null = null;
  private result: RecordedAudio | null = null;
  private handle: CaptureHandle | null = null;
  private ticker: unknown = null;
  private buffer: BoundedPcmBuffer;
  private levels = new LevelAccumulator();
  private lastLevel: AudioLevel = SILENT_LEVEL;
  private levelHistory: number[] = [];
  private startedAt = 0;
  private lastChunkAt = 0;
  private chunks = 0;
  /** True while `driver.start` is pending; the microphone may be live even though there is no handle yet. */
  private startInFlight = false;
  /** Native stops (microphone + audio session restore) that have not finished yet. */
  private pendingReleases = 0;
  private releasing: Promise<void> = Promise.resolve();
  private listeners = new Set<(s: RecordingSnapshot) => void>();

  constructor(driver: CaptureDriver, options: RecordingSessionOptions = {}, clock: RecordingClock = systemClock) {
    this.driver = driver;
    this.clock = clock;
    this.format = options.format ?? TARGET_FORMAT;
    this.maxMs = options.maxMs ?? MAX_RECORDING_MS;
    this.minMs = options.minMs ?? MIN_RECORDING_MS;
    this.stallMs = options.stallMs ?? 1500;
    this.firstChunkMs = options.firstChunkMs ?? 3000;
    this.tickMs = options.tickMs ?? 100;
    this.startTimeoutMs = options.startTimeoutMs ?? 8000;
    this.buffer = new BoundedPcmBuffer(this.format, this.maxMs);
  }

  snapshot(): RecordingSnapshot {
    const active = this.state === 'recording' || this.state === 'stopping';
    return {
      state: this.state,
      permission: this.permission,
      capturedMs: this.result ? this.result.durationMs : pcmDurationMs(this.buffer.byteLength, this.format),
      elapsedMs: this.result ? this.result.wallClockMs : active ? this.clock.now() - this.startedAt : 0,
      meter: this.state === 'recording' ? meterPosition(this.lastLevel) : 0,
      peakDbfs: this.state === 'recording' ? this.lastLevel.peakDbfs : -Infinity,
      error: this.error,
      result: this.result,
      levels: this.state === 'recording' ? this.levelHistory.slice() : [],
    };
  }

  subscribe(listener: (s: RecordingSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Reads the permission without prompting (for display). */
  async refreshPermission(): Promise<MicPermission | null> {
    try {
      this.permission = await this.driver.getPermission();
    } catch {
      this.permission = null;
    }
    this.emit();
    return this.permission;
  }

  /**
   * Requests permission if needed and starts recording. Resolves `false` without touching the
   * current recording when this or another session is already active.
   */
  async start(): Promise<boolean> {
    if (isActiveRecordingState(this.state) || microphoneOwner !== null) return false;
    setMicrophoneOwner(this);
    const gen = ++this.generation;
    this.resetCapture();
    this.error = null;
    this.result = null;
    this.setState('requesting-permission');

    let permission: MicPermission;
    try {
      permission = await this.driver.getPermission();
      if (gen !== this.generation) return false;
      if (permission === 'undetermined' || permission === 'denied') {
        permission = await this.driver.requestPermission();
        if (gen !== this.generation) return false;
      }
    } catch (e) {
      if (gen === this.generation) this.fail('mic-unavailable', e);
      return false;
    }
    this.permission = permission;
    if (permission !== 'granted') {
      this.fail('mic-permission-denied', permission);
      return false;
    }

    this.setState('starting');
    this.startedAt = this.clock.now();
    this.lastChunkAt = this.startedAt;
    let handle: CaptureHandle;
    this.startInFlight = true;
    const native = this.driver.start(this.format, (chunk) => this.onChunk(gen, chunk));
    // A native start that never settles fails the attempt after `startTimeoutMs`, but keeps the
    // microphone locked (startInFlight) until it does settle; a late handle is then stopped.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), this.startTimeoutMs); });
    try {
      const first = await Promise.race([native, timeout]);
      if (first === 'timeout') {
        if (gen === this.generation && this.state === 'starting') this.fail('recording-start-failed', 'microphone did not start in time');
        handle = await native; // keep the lock until native start settles
      } else {
        handle = first;
      }
    } catch (e) {
      this.startInFlight = false;
      if (gen === this.generation && this.state === 'starting') this.fail('recording-start-failed', e);
      else this.releaseOwnership();
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
    this.startInFlight = false;
    if (gen !== this.generation) {
      // Cancelled, disposed or failed while the microphone was starting: release it right away.
      await this.track(handle.stop());
      this.releaseOwnership();
      return false;
    }
    this.handle = handle;
    this.startedAt = this.clock.now();
    this.lastChunkAt = this.startedAt;
    this.ticker = this.clock.setInterval(() => this.tick(gen), this.tickMs);
    this.setState('recording');
    if (this.buffer.full) void this.stop('limit');
    return true;
  }

  /** Stops recording and keeps the audio. No-op unless recording. */
  async stop(reason: StopReason = 'user'): Promise<void> {
    if (this.state !== 'recording') return;
    const gen = this.generation;
    const wallClockMs = this.clock.now() - this.startedAt;
    this.setState('stopping');
    this.clearTicker();
    await this.releaseMicrophone();
    if (gen !== this.generation || (this.state as RecordingState) !== 'stopping') return; // cancelled meanwhile

    const pcm = this.buffer.toBytes();
    const durationMs = pcmDurationMs(pcm.byteLength, this.format);
    const level = this.levels.level();
    const chunks = this.chunks;
    this.resetCapture();
    if (durationMs < this.minMs) {
      this.fail('recording-empty', `${Math.round(durationMs)} ms`);
      return;
    }
    this.result = { pcm, format: this.format, durationMs, wallClockMs, level, silent: isSilent(level), stopReason: reason, chunks };
    this.releaseOwnership();
    this.setState('recorded');
  }

  /** Abandons the current attempt and discards its audio. No-op when nothing is active. */
  async cancel(): Promise<void> {
    if (!isActiveRecordingState(this.state)) return;
    this.generation++;
    this.clearTicker();
    this.resetCapture();
    this.result = null;
    this.setState('cancelled');
    await this.releaseMicrophone();
    this.releaseOwnership();
  }

  /** Forgets a finished recording (recorded, cancelled or failed) and returns to idle. */
  discard(): void {
    if (isActiveRecordingState(this.state)) return;
    this.result = null;
    this.error = null;
    this.resetCapture();
    this.setState('idle');
  }

  /** Call with React Native AppState changes: recording stops when the app goes to the background. */
  handleAppState(appState: string): void {
    if (appState !== 'background') return;
    if (this.state === 'recording') void this.stop('background');
    else if (this.state === 'requesting-permission' || this.state === 'starting') void this.cancel();
  }

  /** Cancels anything active, waits for the microphone to be released and drops listeners. */
  async dispose(): Promise<void> {
    await this.cancel();
    await this.releasing;
    this.result = null;
    this.listeners.clear();
  }

  /** Resolves once any pending microphone release has finished. */
  settled(): Promise<void> {
    return this.releasing;
  }

  private onChunk(gen: number, chunk: CaptureChunk) {
    if (gen !== this.generation) return; // late buffer from an earlier attempt
    if (this.state !== 'recording' && this.state !== 'starting') return;
    if (chunk.sampleRate !== this.format.sampleRate || chunk.channels !== this.format.channels) {
      this.fail('recording-format', `${chunk.sampleRate} Hz, ${chunk.channels} ch`);
      return;
    }
    const bytes = new Uint8Array(chunk.data);
    const accepted = this.buffer.append(bytes);
    if (accepted > 0) this.levels.add(bytes.subarray(0, accepted));
    this.lastLevel = measureLevel(bytes);
    for (const l of chunkMeterLevels(bytes, LEVEL_WINDOWS_PER_CHUNK)) this.levelHistory.push(l);
    if (this.levelHistory.length > LEVEL_HISTORY) this.levelHistory.splice(0, this.levelHistory.length - LEVEL_HISTORY);
    this.lastChunkAt = this.clock.now();
    this.chunks++;
    if (this.state === 'recording' && this.buffer.full) {
      void this.stop('limit');
      return;
    }
    this.emit();
  }

  private tick(gen: number) {
    if (gen !== this.generation || this.state !== 'recording') return;
    const t = this.clock.now();
    if (this.buffer.full || t - this.startedAt >= this.maxMs) {
      void this.stop('limit');
      return;
    }
    const silentFor = t - this.lastChunkAt;
    if (this.chunks === 0 ? silentFor > this.firstChunkMs : silentFor > this.stallMs) {
      this.fail('recording-interrupted', this.chunks === 0 ? 'no audio received' : `no audio for ${silentFor} ms`);
      return;
    }
    this.emit();
  }

  private fail(code: VoiceErrorCode, cause?: unknown) {
    this.generation++;
    this.clearTicker();
    this.resetCapture();
    this.result = null;
    this.error = new VoiceError(code, typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : undefined);
    this.setState('failed');
    void this.releaseMicrophone().then(() => this.releaseOwnership());
  }

  private releaseMicrophone(): Promise<void> {
    const handle = this.handle;
    this.handle = null;
    if (!handle) return this.releasing;
    return this.track(handle.stop());
  }

  /**
   * Chains native stops so `settled()`/`dispose()` can wait for all of them; errors are swallowed.
   * The microphone stays owned until every stop (including the audio session restore) has
   * finished, so a new recording can never overlap a previous recording's teardown.
   */
  private track(p: Promise<void>): Promise<void> {
    this.pendingReleases++;
    const next = this.releasing
      .then(() => p)
      .catch(() => undefined)
      .then(() => {
        this.pendingReleases--;
        this.releaseOwnership();
      });
    this.releasing = next;
    return next;
  }

  /** Gives up the app-wide microphone lock once nothing is active, starting or still being released. */
  private releaseOwnership() {
    if (microphoneOwner !== this) return;
    if (isActiveRecordingState(this.state) || this.handle || this.startInFlight || this.pendingReleases > 0) return;
    setMicrophoneOwner(null);
  }

  private clearTicker() {
    if (this.ticker !== null) this.clock.clearInterval(this.ticker);
    this.ticker = null;
  }

  private resetCapture() {
    this.buffer.clear();
    this.levels = new LevelAccumulator();
    this.lastLevel = SILENT_LEVEL;
    this.levelHistory = [];
    this.chunks = 0;
  }

  private setState(state: RecordingState) {
    this.state = state;
    this.releaseOwnership(); // only once terminal with nothing left to release
    this.emit();
  }

  private emit() {
    const s = this.snapshot();
    for (const l of this.listeners) {
      try {
        l(s);
      } catch {
        // A failing UI listener must never break capture or reach the native callback.
      }
    }
  }
}
