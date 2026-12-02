/**
 * Turns the recording session's measured levels (meter positions 0…1, one per ~25 ms window,
 * oldest first) into waveform bar heights (0…1, oldest first). Pure, so it is unit-tested:
 *
 * - Density: pairs of windows become one bar (~50 ms each), keeping the louder of the two.
 * - Silence: levels at or below the noise floor (≈ −53 dBFS) map to 0, so a quiet room returns
 *   to a flat baseline instead of flickering.
 * - Expressiveness: the remaining range is stretched and lifted with a gentle curve, so normal
 *   speech uses most of the height.
 * - Smoothness: each bar is blended lightly with its neighbours (spatial smoothing only — the
 *   data itself is never invented or animated without sound).
 */
export const WAVEFORM_BARS = 32;
export const NOISE_FLOOR = 0.12;
const CURVE = 0.7;

export function shapeWaveform(levels: readonly number[], bars: number = WAVEFORM_BARS): number[] {
  if (bars <= 0) return [];
  const windows = bars * 2;
  const recent = levels.slice(-windows);
  const padded = [...new Array<number>(Math.max(0, windows - recent.length)).fill(0), ...recent];
  const raw: number[] = [];
  for (let i = 0; i < bars; i++) {
    const level = Math.max(padded[i * 2] ?? 0, padded[i * 2 + 1] ?? 0);
    const clamped = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
    raw.push(clamped <= NOISE_FLOOR ? 0 : Math.pow((clamped - NOISE_FLOOR) / (1 - NOISE_FLOOR), CURVE));
  }
  return raw.map((v, i) => {
    const prev = raw[i - 1] ?? v;
    const next = raw[i + 1] ?? v;
    return Math.min(1, 0.2 * prev + 0.6 * v + 0.2 * next);
  });
}

/** Milliseconds of audio per bar (two ~25 ms windows). */
export const MS_PER_BAR = 50;

/** New bars since the previous update (drives the scroll animation), from captured audio time. */
export function barsAdded(previousCapturedMs: number, nextCapturedMs: number): number {
  const delta = nextCapturedMs - previousCapturedMs;
  if (!(delta > 0)) return 0;
  return Math.min(WAVEFORM_BARS, Math.round(delta / MS_PER_BAR));
}
