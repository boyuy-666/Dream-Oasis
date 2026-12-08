// Milestone 2: PCM maths, level metering, bounded buffering and WAV encoding/parsing (P, V).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const pcm = require('@/voice/audio/pcm');
const { encodeWav, parseWav, WAV_HEADER_BYTES } = require('@/voice/audio/wav');
const { VoiceError } = require('@/voice/errors');

const FORMAT = pcm.TARGET_FORMAT;

/** Int16 little-endian bytes from sample values. */
function int16Bytes(values) {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => view.setInt16(i * 2, v, true));
  return out;
}
function sine(amplitude, ms, hz = 440, sampleRate = 16000) {
  const n = Math.round((ms * sampleRate) / 1000);
  return int16Bytes(Array.from({ length: n }, (_, i) => Math.round(amplitude * 32767 * Math.sin((2 * Math.PI * hz * i) / sampleRate))));
}
const codeOf = (fn) => {
  try { fn(); return null; } catch (e) { return e instanceof VoiceError ? e.code : String(e); }
};

describe('PCM format and durations', () => {
  test('P1 target format is 16 kHz mono signed 16-bit, 60 s limit', () => {
    assert.deepEqual(FORMAT, { sampleRate: 16000, channels: 1 });
    assert.equal(pcm.BYTES_PER_SAMPLE, 2);
    assert.equal(pcm.MAX_RECORDING_MS, 60000);
  });
  test('P2 duration from byte count (whole frames only)', () => {
    assert.equal(pcm.pcmDurationMs(32000, FORMAT), 1000);
    assert.equal(pcm.pcmDurationMs(32001, FORMAT), 1000);
    assert.equal(pcm.pcmDurationMs(64000, { sampleRate: 16000, channels: 2 }), 1000);
    assert.equal(pcm.pcmDurationMs(0, FORMAT), 0);
    assert.equal(pcm.pcmDurationMs(100, { sampleRate: 0, channels: 1 }), 0);
  });
  test('P3 bytes for a duration, frame aligned', () => {
    assert.equal(pcm.pcmBytesForMs(60000, FORMAT), 1920000);
    assert.equal(pcm.pcmBytesForMs(0.03, FORMAT), 0);
    assert.equal(pcm.pcmBytesForMs(1, { sampleRate: 16000, channels: 2 }) % 4, 0);
  });
});

describe('audio level', () => {
  test('P5 digital silence: zero level, -Infinity dBFS, meter empty, silent', () => {
    const level = pcm.measureLevel(new Uint8Array(3200));
    assert.equal(level.rms, 0);
    assert.equal(level.peakDbfs, -Infinity);
    assert.equal(pcm.meterPosition(level), 0);
    assert.ok(pcm.isSilent(level));
  });
  test('P6 full-scale square wave is 0 dBFS peak and RMS', () => {
    const level = pcm.measureLevel(int16Bytes([-32768, -32768, -32768, -32768]));
    assert.equal(level.peak, 1);
    assert.equal(level.rms, 1);
    assert.equal(level.peakDbfs, 0);
    assert.equal(pcm.meterPosition(level), 1);
  });
  test('P7 half-scale sine: RMS ≈ 0.354 (-9 dBFS), peak ≈ -6 dBFS', () => {
    const level = pcm.measureLevel(sine(0.5, 100));
    assert.ok(Math.abs(level.rms - 0.3536) < 0.002, String(level.rms));
    assert.ok(Math.abs(level.rmsDbfs + 9.03) < 0.05, String(level.rmsDbfs));
    assert.ok(Math.abs(level.peakDbfs + 6.02) < 0.05, String(level.peakDbfs));
    assert.equal(level.samples, 1600);
  });
  test('P8 quiet room noise (-60 dBFS) reads as silence; speech-level audio does not', () => {
    assert.ok(pcm.isSilent(pcm.measureLevel(sine(0.001, 100))));
    assert.ok(!pcm.isSilent(pcm.measureLevel(sine(0.1, 100))));
  });
  test('P9 meter is monotonic on a dB scale and clamped to 0…1', () => {
    const levels = [0.0005, 0.005, 0.05, 0.5].map((a) => pcm.meterPosition(pcm.measureLevel(sine(a, 50))));
    for (let i = 1; i < levels.length; i++) assert.ok(levels[i] > levels[i - 1]);
    assert.ok(levels.every((v) => v >= 0 && v <= 1));
  });
  test('P10 accumulator over chunks equals one measurement of the whole', () => {
    const a = sine(0.2, 100);
    const b = sine(0.7, 100, 220);
    const acc = new pcm.LevelAccumulator();
    acc.add(a);
    acc.add(b);
    const whole = new Uint8Array(a.length + b.length);
    whole.set(a);
    whole.set(b, a.length);
    const one = pcm.measureLevel(whole);
    assert.ok(Math.abs(acc.level().rms - one.rms) < 1e-9);
    assert.equal(acc.level().peak, one.peak);
  });
  test('P11 odd trailing byte and offset views are handled', () => {
    const bytes = int16Bytes([1000, -1000, 5]);
    const odd = bytes.subarray(0, 5);
    assert.equal(pcm.measureLevel(odd).samples, 2);
    const offsetView = new Uint8Array(bytes.buffer, 2, 2);
    assert.equal(pcm.measureLevel(offsetView).peak, 1000 / 32768);
  });
});

describe('bounded PCM buffer', () => {
  test('P12 caps memory at the limit and reports full', () => {
    const buffer = new pcm.BoundedPcmBuffer(FORMAT, 1000);
    assert.equal(buffer.maxBytes, 32000);
    assert.equal(buffer.append(new Uint8Array(20000)), 20000);
    assert.equal(buffer.append(new Uint8Array(20000)), 12000);
    assert.ok(buffer.full);
    assert.equal(buffer.append(new Uint8Array(100)), 0);
    assert.equal(buffer.toBytes().byteLength, 32000);
  });
  test('P13 60 s at 16 kHz mono int16 is bounded at 1.92 MB', () => {
    const buffer = new pcm.BoundedPcmBuffer(FORMAT, pcm.MAX_RECORDING_MS);
    for (let i = 0; i < 700; i++) buffer.append(new Uint8Array(3200)); // 70 s offered
    assert.equal(buffer.byteLength, 1920000);
  });
  test('P14 keeps whole frames and copies input (native buffers may be reused)', () => {
    const buffer = new pcm.BoundedPcmBuffer({ sampleRate: 16000, channels: 2 }, 1000);
    assert.equal(buffer.append(new Uint8Array(7)), 4);
    const src = int16Bytes([7, 8]);
    buffer.append(src);
    src.fill(0);
    assert.deepEqual(Array.from(buffer.toBytes().subarray(4)), Array.from(int16Bytes([7, 8])));
    buffer.clear();
    assert.equal(buffer.byteLength, 0);
  });
});

describe('WAV encoding', () => {
  const data = sine(0.3, 250);
  const wav = encodeWav(data, FORMAT);
  const view = new DataView(wav.buffer);
  const ascii = (o) => String.fromCharCode(...wav.subarray(o, o + 4));
  test('V1 canonical 44-byte RIFF header with correct sizes', () => {
    assert.equal(WAV_HEADER_BYTES, 44);
    assert.equal(wav.byteLength, 44 + data.byteLength);
    assert.equal(ascii(0), 'RIFF');
    assert.equal(view.getUint32(4, true), 36 + data.byteLength);
    assert.equal(ascii(8), 'WAVE');
    assert.equal(ascii(12), 'fmt ');
    assert.equal(view.getUint32(16, true), 16);
    assert.equal(ascii(36), 'data');
    assert.equal(view.getUint32(40, true), data.byteLength);
  });
  test('V2 PCM, 1 channel, 16 kHz, 32000 B/s, block 2, 16-bit', () => {
    assert.equal(view.getUint16(20, true), 1);
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getUint32(28, true), 32000);
    assert.equal(view.getUint16(32, true), 2);
    assert.equal(view.getUint16(34, true), 16);
  });
  test('V3 samples are copied unchanged after the header', () => {
    assert.deepEqual(Array.from(wav.subarray(44)), Array.from(data));
  });
  test('V4 parse round-trip reports format and duration', () => {
    const info = parseWav(wav);
    assert.deepEqual(info, { sampleRate: 16000, channels: 1, bitsPerSample: 16, dataOffset: 44, dataBytes: data.byteLength, durationMs: 250 });
  });
  test('V5 stereo and other rates are encoded correctly', () => {
    const info = parseWav(encodeWav(new Uint8Array(4 * 48000), { sampleRate: 48000, channels: 2 }));
    assert.equal(info.durationMs, 1000);
    assert.equal(info.channels, 2);
  });
  test('V6 an incomplete trailing frame is dropped', () => {
    assert.equal(encodeWav(new Uint8Array(5), FORMAT).byteLength, 48);
  });
  test('V7 invalid formats are refused', () => {
    assert.equal(codeOf(() => encodeWav(data, { sampleRate: 0, channels: 1 })), 'audio-invalid');
    assert.equal(codeOf(() => encodeWav(data, { sampleRate: 16000, channels: 0 })), 'audio-invalid');
    assert.equal(codeOf(() => encodeWav(data, { sampleRate: 16000.5, channels: 1 })), 'audio-invalid');
  });
});

describe('WAV parsing and validation', () => {
  const good = encodeWav(sine(0.3, 100), FORMAT);
  const mutate = (fn) => {
    const copy = good.slice();
    fn(new DataView(copy.buffer), copy);
    return copy;
  };
  // Phase 1: the Voice Lab's JFK sample (a real file with a LIST chunk) was removed; the same case
  // is now built in memory: a LIST chunk between "fmt " and "data", as many WAV writers add.
  test('V8 a WAV with a LIST chunk before data parses: offset after the chunk, same format and duration', () => {
    const list = new Uint8Array(8 + 26);
    const lv = new DataView(list.buffer);
    list.set([0x4c, 0x49, 0x53, 0x54], 0); // "LIST"
    lv.setUint32(4, 26, true);
    list.set(new TextEncoder().encode('INFOISFT\x0e\x00\x00\x00Lavf58.76.100\x00'), 8);
    const withList = new Uint8Array(good.byteLength + list.byteLength);
    withList.set(good.subarray(0, 36), 0); // RIFF header + fmt chunk
    withList.set(list, 36);
    withList.set(good.subarray(36), 36 + list.byteLength); // data chunk
    new DataView(withList.buffer).setUint32(4, withList.byteLength - 8, true); // RIFF size
    const plain = parseWav(good);
    const info = parseWav(withList);
    assert.equal(info.sampleRate, 16000);
    assert.equal(info.channels, 1);
    assert.equal(info.dataOffset, plain.dataOffset + list.byteLength);
    assert.ok(info.dataOffset > 44);
    assert.equal(info.durationMs, plain.durationMs);
  });
  test('V9 empty (header-only) recording is rejected', () => {
    assert.equal(codeOf(() => parseWav(encodeWav(new Uint8Array(0), FORMAT))), 'audio-invalid');
  });
  test('V10 non-RIFF, too short and non-WAVE input is rejected', () => {
    assert.equal(codeOf(() => parseWav(new Uint8Array(0))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v, b) => b.set([0x52, 0x49, 0x46, 0x58], 0)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v, b) => b.set([0x41, 0x56, 0x49, 0x20], 8)))), 'audio-invalid');
  });
  test('V11 float, 8-bit and 24-bit audio is rejected (whisper.rn accepts 16-bit PCM only)', () => {
    assert.equal(codeOf(() => parseWav(mutate((v) => v.setUint16(20, 3, true)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v) => v.setUint16(34, 8, true)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v) => v.setUint16(34, 24, true)))), 'audio-invalid');
  });
  test('V12 truncated data chunk, bad block align and zero rate/channels are rejected', () => {
    assert.equal(codeOf(() => parseWav(good.subarray(0, good.byteLength - 10))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v) => v.setUint16(32, 4, true)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v) => v.setUint32(24, 0, true)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v) => { v.setUint16(22, 0, true); v.setUint16(32, 0, true); }))), 'audio-invalid');
  });
  test('V13 missing fmt or data chunk is rejected', () => {
    assert.equal(codeOf(() => parseWav(mutate((v, b) => b.set([0x4a, 0x55, 0x4e, 0x4b], 12)))), 'audio-invalid');
    assert.equal(codeOf(() => parseWav(mutate((v, b) => b.set([0x4a, 0x55, 0x4e, 0x4b], 36)))), 'audio-invalid');
  });
  test('V14 odd-sized extra chunk is skipped with its pad byte', () => {
    const extra = new Uint8Array(8 + 3 + 1);
    extra.set([0x6a, 0x75, 0x6e, 0x6b]);
    new DataView(extra.buffer).setUint32(4, 3, true);
    const body = good.subarray(12);
    const file = new Uint8Array(12 + extra.length + body.length);
    file.set(good.subarray(0, 12));
    file.set(extra, 12);
    file.set(body, 12 + extra.length);
    new DataView(file.buffer).setUint32(4, file.length - 8, true);
    assert.equal(parseWav(file).durationMs, 100);
  });
  test('V15 WAVE_FORMAT_EXTENSIBLE with the PCM sub-format is accepted', () => {
    const fmt = new Uint8Array(8 + 40);
    const v = new DataView(fmt.buffer);
    fmt.set([0x66, 0x6d, 0x74, 0x20]);
    v.setUint32(4, 40, true);
    v.setUint16(8, 0xfffe, true);
    v.setUint16(10, 1, true);
    v.setUint32(12, 16000, true);
    v.setUint32(16, 32000, true);
    v.setUint16(20, 2, true);
    v.setUint16(22, 16, true);
    v.setUint16(24, 22, true);
    v.setUint16(32, 1, true); // sub-format GUID starts with 0x0001 = PCM
    const data = good.subarray(36);
    const file = new Uint8Array(12 + fmt.length + data.length);
    file.set(good.subarray(0, 12));
    file.set(fmt, 12);
    file.set(data, 12 + fmt.length);
    assert.equal(parseWav(file).sampleRate, 16000);
  });
});
