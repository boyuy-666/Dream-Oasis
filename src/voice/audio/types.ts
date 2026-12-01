/**
 * Platform-neutral microphone capture interface. `RecordingSession` depends only on this, so it
 * is unit-tested with a fake driver and the expo-audio implementation can be swapped later.
 */
import type { PcmFormat } from './pcm';

/**
 * Microphone permission as the recorder sees it. `blocked` means denied and iOS will not show the
 * prompt again (the user has to change it in Settings); restricted devices also report `blocked`.
 */
export type MicPermission = 'granted' | 'undetermined' | 'denied' | 'blocked';

export interface CaptureChunk {
  /** Little-endian signed 16-bit PCM. */
  data: ArrayBuffer;
  /** Format the native layer says this chunk is in. */
  sampleRate: number;
  channels: number;
}

export interface CaptureHandle {
  /** Stops the microphone, releases native resources and restores the audio session. Idempotent. */
  stop(): Promise<void>;
}

export interface CaptureDriver {
  getPermission(): Promise<MicPermission>;
  /** Shows the system prompt when iOS still allows it; otherwise returns the current state. */
  requestPermission(): Promise<MicPermission>;
  /** Starts the microphone in `format`, delivering chunks to `onChunk` until the handle is stopped. */
  start(format: PcmFormat, onChunk: (chunk: CaptureChunk) => void): Promise<CaptureHandle>;
}
