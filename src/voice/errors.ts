/** Every failure the voice module can report. Codes are stable; messages are calm and user-facing. */
export type VoiceErrorCode =
  | 'engine-unavailable'
  | 'engine-init-failed'
  | 'engine-not-loaded'
  | 'engine-busy'
  | 'model-unknown'
  | 'model-missing'
  | 'model-evicted'
  | 'model-not-local'
  | 'model-corrupt'
  | 'insufficient-storage'
  | 'download-in-progress'
  | 'download-cancelled'
  | 'download-failed'
  | 'size-mismatch'
  | 'checksum-mismatch'
  | 'storage-error'
  | 'audio-not-local'
  | 'sample-unavailable'
  | 'transcription-failed'
  | 'benchmark-failed'
  | 'mic-permission-denied'
  | 'mic-unavailable'
  | 'recording-busy'
  | 'recording-start-failed'
  | 'recording-interrupted'
  | 'recording-format'
  | 'recording-empty'
  | 'recording-file-failed'
  | 'audio-invalid';

export const VOICE_ERROR_MESSAGES: Record<VoiceErrorCode, string> = {
  'engine-unavailable': 'The on-device speech engine is not part of this build. Use the Dream Oasis development build, not Expo Go.',
  'engine-init-failed': 'The speech model could not be loaded.',
  'engine-not-loaded': 'Load the speech model first.',
  'engine-busy': 'The speech engine is still working on the previous request.',
  'model-unknown': 'This speech model is not in the catalog.',
  'model-missing': 'The speech model is not on this iPhone yet. Downloading it needs an internet connection; you can keep writing your dream by hand.',
  'model-evicted': 'iOS removed the speech model to free up space. Download it again (an internet connection is needed); you can keep writing your dream by hand meanwhile.',
  'model-not-local': 'Speech models and audio are only read from files on this device.',
  'model-corrupt': 'The downloaded speech model is damaged and was removed. Please download it again.',
  'insufficient-storage': 'There is not enough free space on this iPhone for the speech model.',
  'download-in-progress': 'This speech model is already downloading.',
  'download-cancelled': 'The download was cancelled.',
  'download-failed': 'The speech model could not be downloaded. An internet connection is needed to download it; you can keep writing your dream by hand.',
  'size-mismatch': 'The downloaded file has the wrong size and was removed.',
  'checksum-mismatch': 'The downloaded file did not pass its integrity check and was removed.',
  'storage-error': 'The speech model files could not be read or written.',
  'audio-not-local': 'Only audio files stored on this device can be transcribed.',
  'sample-unavailable': 'The sample recording could not be prepared.',
  'transcription-failed': 'The recording could not be transcribed.',
  'benchmark-failed': 'The benchmark could not be completed.',
  'mic-permission-denied': 'Dream Oasis is not allowed to use the microphone. You can allow it in Settings › Dream Oasis › Microphone; you can keep writing your dream by hand.',
  'mic-unavailable': 'The microphone could not be checked in this build.',
  'recording-busy': 'A recording is already in progress.',
  'recording-start-failed': 'The microphone could not be started. Another app may be using it.',
  'recording-interrupted': 'The recording stopped unexpectedly (for example, a call or another app took the microphone).',
  'recording-format': 'The microphone delivered audio in an unexpected format, so the recording was discarded.',
  'recording-empty': 'The recording is too short to transcribe.',
  'recording-file-failed': 'The recording could not be saved for transcription.',
  'audio-invalid': 'The audio file is not a valid 16-bit PCM WAV recording.',
};

export class VoiceError extends Error {
  readonly code: VoiceErrorCode;
  /** Technical detail for diagnostics (never contains speech or dream text). */
  readonly detail?: string;

  constructor(code: VoiceErrorCode, detail?: string) {
    super(VOICE_ERROR_MESSAGES[code]);
    this.name = 'VoiceError';
    this.code = code;
    this.detail = detail;
  }
}

/** Normalises any thrown value; an existing VoiceError keeps its own code. */
export function toVoiceError(error: unknown, fallback: VoiceErrorCode): VoiceError {
  if (error instanceof VoiceError) return error;
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
  return new VoiceError(fallback, detail);
}
