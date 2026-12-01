/**
 * Pure helpers for 16-bit PCM audio: format constants, level metering, duration maths and a
 * bounded accumulator. No native or React Native imports, so everything here is unit-tested in
 * Node (`npm run test:voice`).
 */

/** What Whisper expects and what the recorder asks the microphone for: 16 kHz, mono, signed 16-bit. */
export const TARGET_SAMPLE_RATE = 16_000;
export const TARGET_CHANNELS = 1;
export const BYTES_PER_SAMPLE = 2;

/** Microphone Test limit; recording stops on its own when it is reached. */
export const MAX_RECORDING_MS = 60_000;
/** Anything shorter is rejected as an empty recording. */
export const MIN_RECORDING_MS = 500;

export interface PcmFormat {
  sampleRate: number;
  channels: number;
}

export const TARGET_FORMAT: PcmFormat = { sampleRate: TARGET_SAMPLE_RATE, channels: TARGET_CHANNELS };

/** Bytes in one frame (one sample for every channel). */
export function frameBytes(format: PcmFormat): number {
  return format.channels * BYTES_PER_SAMPLE;
}

/** Duration of `byteLength` bytes of 16-bit PCM, in milliseconds (incomplete frames are ignored). */
export function pcmDurationMs(byteLength: number, format: PcmFormat): number {
  if (format.sampleRate <= 0 || format.channels <= 0 || byteLength <= 0) return 0;
  const frames = Math.floor(byteLength / frameBytes(format));
  return (frames * 1000) / format.sampleRate;
}

/** Byte length of `ms` milliseconds of 16-bit PCM, rounded down to whole frames. */
export function pcmBytesForMs(ms: number, format: PcmFormat): number {
  if (ms <= 0) return 0;
  return Math.floor((ms * format.sampleRate) / 1000) * frameBytes(format);
}

/** Real-time factor: processing time divided by audio duration (lower is faster; < 1 is faster than real time). */
export function realTimeFactor(elapsedMs: number, audioMs: number): number | null {
  if (!(audioMs > 0) || !(elapsedMs >= 0)) return null;
  return elapsedMs / audioMs;
}

export interface AudioLevel {
  /** Root mean square of the samples, 0…1 of full scale. */
  rms: number;
  /** Largest absolute sample, 0…1 of full scale. */
  peak: number;
  /** RMS in dBFS (-Infinity for digital silence). */
  rmsDbfs: number;
  /** Peak in dBFS (-Infinity for digital silence). */
  peakDbfs: number;
  /** Samples measured. */
  samples: number;
}

export const SILENT_LEVEL: AudioLevel = { rms: 0, peak: 0, rmsDbfs: -Infinity, peakDbfs: -Infinity, samples: 0 };

export function toDbfs(amplitude: number): number {
  return amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity;
}

/**
 * Measures little-endian signed 16-bit samples. `bytes` may hold any number of channels; an odd
 * trailing byte is ignored. Full scale is 32768.
 */
export function measureLevel(bytes: Uint8Array): AudioLevel {
  const count = Math.floor(bytes.byteLength / 2);
  if (count === 0) return SILENT_LEVEL;
  const view = new DataView(bytes.buffer, bytes.byteOffset, count * 2);
  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < count; i++) {
    const v = view.getInt16(i * 2, true);
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
    sumSquares += v * v;
  }
  const rms = Math.min(1, Math.sqrt(sumSquares / count) / 32768);
  const peakScaled = Math.min(1, peak / 32768);
  return { rms, peak: peakScaled, rmsDbfs: toDbfs(rms), peakDbfs: toDbfs(peakScaled), samples: count };
}

/** Running totals so the whole recording's level can be reported without keeping every chunk's level. */
export class LevelAccumulator {
  private sumSquares = 0;
  private peakAbs = 0;
  private count = 0;

  add(bytes: Uint8Array): void {
    const count = Math.floor(bytes.byteLength / 2);
    if (count === 0) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, count * 2);
    for (let i = 0; i < count; i++) {
      const v = view.getInt16(i * 2, true);
      const a = v < 0 ? -v : v;
      if (a > this.peakAbs) this.peakAbs = a;
      this.sumSquares += v * v;
    }
    this.count += count;
  }

  level(): AudioLevel {
    if (this.count === 0) return SILENT_LEVEL;
    const rms = Math.min(1, Math.sqrt(this.sumSquares / this.count) / 32768);
    const peak = Math.min(1, this.peakAbs / 32768);
    return { rms, peak, rmsDbfs: toDbfs(rms), peakDbfs: toDbfs(peak), samples: this.count };
  }
}

/** Below this peak level a whole recording is treated as silence (no usable speech). */
export const SILENCE_PEAK_DBFS = -45;

export function isSilent(level: AudioLevel): boolean {
  return level.samples === 0 || level.peakDbfs < SILENCE_PEAK_DBFS;
}

/** Lowest level the meter shows; quieter input reads as an empty meter. */
export const METER_FLOOR_DBFS = -60;

/** Maps an RMS level to a 0…1 meter position on a dB scale (diagnostic only, not calibrated SPL). */
export function meterPosition(level: AudioLevel): number {
  if (!(level.rmsDbfs > METER_FLOOR_DBFS)) return 0;
  return Math.min(1, (level.rmsDbfs - METER_FLOOR_DBFS) / -METER_FLOOR_DBFS);
}

/**
 * Splits one buffer into `parts` equal windows and returns each window's meter position (0…1).
 * Used for the recording waveform, so it always reflects captured audio.
 */
export function chunkMeterLevels(bytes: Uint8Array, parts: number): number[] {
  const samples = Math.floor(bytes.byteLength / 2);
  const n = Math.max(1, Math.min(parts, samples));
  if (samples === 0) return [];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const start = Math.floor((i * samples) / n) * 2;
    const end = Math.floor(((i + 1) * samples) / n) * 2;
    out.push(meterPosition(measureLevel(bytes.subarray(start, end))));
  }
  return out;
}

/**
 * Collects PCM chunks up to a fixed byte limit (so memory stays bounded) and keeps whole frames
 * only. `append` returns how many bytes were accepted; once `full` is true further bytes are dropped.
 */
export class BoundedPcmBuffer {
  private chunks: Uint8Array[] = [];
  private length = 0;
  readonly maxBytes: number;
  private readonly frame: number;

  constructor(format: PcmFormat, maxMs: number) {
    this.frame = frameBytes(format);
    this.maxBytes = pcmBytesForMs(maxMs, format);
  }

  get byteLength(): number {
    return this.length;
  }

  get full(): boolean {
    return this.length >= this.maxBytes;
  }

  append(bytes: Uint8Array): number {
    const room = this.maxBytes - this.length;
    if (room <= 0) return 0;
    let take = Math.min(room, bytes.byteLength);
    take -= take % this.frame;
    if (take <= 0) return 0;
    // Copy: the native layer may reuse or release the buffer it handed over.
    this.chunks.push(bytes.slice(0, take));
    this.length += take;
    return take;
  }

  /** Concatenates everything collected into one array. */
  toBytes(): Uint8Array {
    const out = new Uint8Array(this.length);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  clear(): void {
    this.chunks = [];
    this.length = 0;
  }
}
