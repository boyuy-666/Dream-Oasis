import {
  AudioModule,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioStream,
  type AudioStreamBuffer,
} from 'expo-audio';

import type { PcmFormat } from './pcm';
import { toMicPermission } from './permission';
import type { CaptureDriver, CaptureHandle } from './types';

/**
 * `CaptureDriver` on expo-audio 58.0.12's `AudioStream` (AVAudioEngine input tap → AVAudioConverter),
 * already compiled into the Milestone 1 development build, so no native change is needed.
 *
 * What the installed native code does (ios/AudioStream.swift, ios/AudioModule.swift):
 * - `start()` checks the microphone permission, sets the session to `.record` / `.measurement`,
 *   asks for the requested sample rate, activates the session and installs a tap delivering
 *   ~100 ms buffers converted to the requested format (here 16 kHz, mono, interleaved int16).
 * - Each `audioStreamBuffer` event carries the converted `data` plus the `sampleRate` / `channels`
 *   of that conversion target; the session checks them against what it asked for.
 * - `stop()` removes the tap, stops the engine and deactivates the session ~100 ms later (letting
 *   other apps' audio resume), but leaves the session category at `.record`. `restoreAudioSession`
 *   puts it back to the iOS default (`.soloAmbient`, which is what this app used before recording),
 *   so later sounds obey the silent switch again.
 * - Audio interruptions (calls, Siri) are not reported for streams; the session's watchdog
 *   detects the stalled stream instead.
 */
export function createExpoAudioCaptureDriver(): CaptureDriver {
  return {
    getPermission: async () => toMicPermission(await getRecordingPermissionsAsync()),
    requestPermission: async () => toMicPermission(await requestRecordingPermissionsAsync()),
    async start(format: PcmFormat, onChunk) {
      // `AudioModule` is the native module object (eslint's import plugin mistakes it for a namespace).
      // eslint-disable-next-line import/namespace
      const stream: AudioStream = new AudioModule.AudioStream({ sampleRate: format.sampleRate, channels: format.channels, encoding: 'int16' });
      const subscription = stream.addListener('audioStreamBuffer', (buffer: AudioStreamBuffer) => {
        onChunk({ data: buffer.data, sampleRate: buffer.sampleRate, channels: buffer.channels });
      });
      let stopped = false;
      const stop = async () => {
        if (stopped) return;
        stopped = true;
        subscription.remove();
        try {
          stream.stop();
        } finally {
          try { stream.release(); } catch { /* already released */ }
          await restoreAudioSession();
        }
      };
      try {
        await stream.start();
      } catch (e) {
        await stop().catch(() => undefined);
        throw e;
      }
      const handle: CaptureHandle = { stop };
      return handle;
    },
  };
}

/** Returns the shared audio session to the iOS default category after recording. Best effort. */
export async function restoreAudioSession(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'doNotMix',
      allowsRecording: false,
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: false,
    });
  } catch {
    // The stream is already stopped; a category we could not restore only affects later playback.
  }
}
