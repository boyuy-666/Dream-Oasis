/**
 * Minimal RIFF/WAVE support for 16-bit PCM: write the canonical 44-byte header and parse/validate
 * files before they reach Whisper. whisper.rn 0.7.4 reads WAV itself (RIFF/WAVE, PCM or
 * PCM-extensible, 16-bit only, any channel count and sample rate, resampled to 16 kHz), so we
 * write exactly the format it accepts without resampling: 16 kHz mono.
 */
import { VoiceError } from '../errors';
import { BYTES_PER_SAMPLE, pcmDurationMs, PcmFormat } from './pcm';

export const WAV_HEADER_BYTES = 44;
const WAVE_FORMAT_PCM = 1;
const WAVE_FORMAT_EXTENSIBLE = 0xfffe;
const BITS_PER_SAMPLE = BYTES_PER_SAMPLE * 8;

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function readAscii(view: DataView, offset: number, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) s += String.fromCharCode(view.getUint8(offset + i));
  return s;
}

/** Wraps little-endian 16-bit PCM in a WAV container. Incomplete trailing frames are dropped. */
export function encodeWav(pcm: Uint8Array, format: PcmFormat): Uint8Array {
  const { sampleRate, channels } = format;
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) throw new VoiceError('audio-invalid', 'sample rate');
  if (!Number.isInteger(channels) || channels <= 0 || channels > 8) throw new VoiceError('audio-invalid', 'channels');
  const blockAlign = channels * BYTES_PER_SAMPLE;
  const dataBytes = pcm.byteLength - (pcm.byteLength % blockAlign);
  if (WAV_HEADER_BYTES + dataBytes > 0xffffffff) throw new VoiceError('audio-invalid', 'too long');

  const out = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(out.buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, WAVE_FORMAT_PCM, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  out.set(pcm.subarray(0, dataBytes), WAV_HEADER_BYTES);
  return out;
}

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Offset of the PCM data. */
  dataOffset: number;
  /** PCM byte count (whole frames). */
  dataBytes: number;
  durationMs: number;
}

/**
 * Parses and validates a WAV file. Throws `audio-invalid` for anything Whisper would refuse or
 * that is truncated, mislabelled or empty — stricter than whisper.rn, which tolerates a data
 * chunk that runs past the end of the file.
 */
export function parseWav(bytes: Uint8Array): WavInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12 || readAscii(view, 0, 4) !== 'RIFF' || readAscii(view, 8, 4) !== 'WAVE') {
    throw new VoiceError('audio-invalid', 'not RIFF/WAVE');
  }
  let fmt: { format: number; channels: number; sampleRate: number; blockAlign: number; bits: number } | null = null;
  let data: { offset: number; size: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = readAscii(view, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (body + size > bytes.byteLength) throw new VoiceError('audio-invalid', `chunk ${id.trim()} truncated`);
    if (id === 'fmt ') {
      if (size < 16) throw new VoiceError('audio-invalid', 'fmt chunk too small');
      fmt = {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        blockAlign: view.getUint16(body + 12, true),
        bits: view.getUint16(body + 14, true),
      };
      if (fmt.format === WAVE_FORMAT_EXTENSIBLE && size >= 40) {
        fmt.format = view.getUint16(body + 24, true); // first two bytes of the sub-format GUID
      }
    } else if (id === 'data') {
      data = { offset: body, size };
    }
    if (fmt && data) break;
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  if (!fmt) throw new VoiceError('audio-invalid', 'missing fmt chunk');
  if (!data) throw new VoiceError('audio-invalid', 'missing data chunk');
  if (fmt.format !== WAVE_FORMAT_PCM) throw new VoiceError('audio-invalid', 'not PCM');
  if (fmt.bits !== BITS_PER_SAMPLE) throw new VoiceError('audio-invalid', `${fmt.bits}-bit`);
  if (fmt.channels <= 0) throw new VoiceError('audio-invalid', 'channels');
  if (fmt.sampleRate <= 0) throw new VoiceError('audio-invalid', 'sample rate');
  if (fmt.blockAlign !== fmt.channels * BYTES_PER_SAMPLE) throw new VoiceError('audio-invalid', 'block align');
  const dataBytes = data.size - (data.size % fmt.blockAlign);
  if (dataBytes === 0) throw new VoiceError('audio-invalid', 'no audio data');
  const format = { sampleRate: fmt.sampleRate, channels: fmt.channels };
  return { ...format, bitsPerSample: fmt.bits, dataOffset: data.offset, dataBytes, durationMs: pcmDurationMs(dataBytes, format) };
}
