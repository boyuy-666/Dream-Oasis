// Milestone 2: recording session state machine with a fake microphone and a manual clock (S).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { RecordingSession, isMicrophoneBusy, whenMicrophoneFree, LEVEL_HISTORY } = require('@/voice/audio/recordingSession');
const { chunkMeterLevels } = require('@/voice/audio/pcm');
const { waitFor, nextTurn } = require('../helpers/async');
const { toMicPermission } = require('@/voice/audio/permission');

/** One event-loop turn — deliberately not the shared three-turn `flush()` (these tests depend on it). */
const flush = nextTurn;

/** Manual clock: `advance(ms)` moves time and fires due interval callbacks. */
function manualClock() {
  let now = 1_000_000;
  const timers = new Map();
  let nextId = 1;
  return {
    now: () => now,
    setInterval(cb, ms) { const id = nextId++; timers.set(id, { cb, ms, due: now + ms }); return id; },
    clearInterval(id) { timers.delete(id); },
    active: () => timers.size,
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.due <= end && (!next || t.due < next.t.due)) next = { id, t };
        if (!next) break;
        now = next.t.due;
        next.t.due += next.t.ms;
        next.t.cb();
      }
      now = end;
    },
  };
}

/**
 * Fake CaptureDriver. `emit(ms, amplitude)` delivers that much 16 kHz mono int16 audio as one chunk.
 * Tracks live handles so tests can assert the microphone is always released.
 */
function fakeDriver(o = {}) {
  const d = {
    permission: o.permission ?? 'granted',
    promptAnswer: o.promptAnswer ?? 'granted',
    prompts: 0,
    starts: 0,
    stops: 0,
    live: 0,
    failStart: false,
    stopFails: false,
    pendingStart: null,
    onChunk: null,
    chunkFormat: { sampleRate: 16000, channels: 1 },
    async getPermission() { return d.permission; },
    async requestPermission() { d.prompts++; if (d.permission === 'undetermined') d.permission = d.promptAnswer; return d.permission; },
    pendingStop: null,
    async start(format, onChunk) {
      d.starts++;
      d.format = format;
      if (d.failStart) throw new Error('AVAudioEngine failed');
      d.live++;
      d.onChunk = onChunk;
      let stopped = false;
      const handle = {
        async stop() {
          if (stopped) return;
          stopped = true;
          d.stops++;
          if (o.deferStop) await new Promise((resolve) => { d.pendingStop = resolve; });
          d.live--;
          if (d.stopFails) throw new Error('stop failed');
        },
      };
      if (o.deferStart) {
        return new Promise((resolve) => { d.pendingStart = () => resolve(handle); });
      }
      return handle;
    },
    emit(ms, amplitude = 0.3, fmt = d.chunkFormat) {
      const n = Math.round((ms * fmt.sampleRate) / 1000) * fmt.channels;
      const bytes = new Uint8Array(n * 2);
      const v = new DataView(bytes.buffer);
      for (let i = 0; i < n; i++) v.setInt16(i * 2, Math.round(amplitude * 32767 * Math.sin(i / 3)), true);
      d.onChunk({ data: bytes.buffer, sampleRate: fmt.sampleRate, channels: fmt.channels });
    },
  };
  return d;
}

/** Records audio in 100 ms chunks while advancing the clock. */
function feed(driver, clock, ms, amplitude) {
  for (let t = 0; t < ms; t += 100) {
    driver.emit(100, amplitude);
    clock.advance(100);
  }
}

async function newSession(driverOptions, sessionOptions) {
  const clock = manualClock();
  const driver = fakeDriver(driverOptions);
  const session = new RecordingSession(driver, sessionOptions, clock);
  const states = [];
  session.subscribe((s) => { if (states.at(-1) !== s.state) states.push(s.state); });
  return { clock, driver, session, states };
}

describe('recording: normal flow', () => {
  test('S1 start → recording → stop → recorded with measured duration and level', async () => {
    const { clock, driver, session, states } = await newSession();
    assert.equal(await session.start(), true);
    assert.deepEqual(driver.format, { sampleRate: 16000, channels: 1 });
    feed(driver, clock, 3000, 0.3);
    await session.stop();
    const snap = session.snapshot();
    assert.deepEqual(states, ['requesting-permission', 'starting', 'recording', 'stopping', 'recorded']);
    assert.equal(snap.result.durationMs, 3000);
    assert.equal(snap.result.wallClockMs, 3000);
    assert.equal(snap.result.pcm.byteLength, 96000);
    assert.equal(snap.result.stopReason, 'user');
    assert.equal(snap.result.chunks, 30);
    assert.equal(snap.result.silent, false);
    assert.ok(snap.result.level.peakDbfs > -12 && snap.result.level.peakDbfs < -9);
    assert.equal(driver.live, 0);
    assert.equal(clock.active(), 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S2 timer and meter update while recording', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    const seen = [];
    session.subscribe((s) => seen.push(s));
    feed(driver, clock, 500, 0.5);
    const last = seen.at(-1);
    assert.equal(last.state, 'recording');
    assert.equal(last.capturedMs, 500);
    assert.equal(last.elapsedMs, 500);
    assert.ok(last.meter > 0.5 && last.meter <= 1);
    await session.cancel();
  });
  test('S3 silence is recorded but flagged as silent', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 1500, 0.0005);
    await session.stop();
    assert.equal(session.snapshot().result.silent, true);
  });
});

describe('recording: permission', () => {
  test('S4 undetermined → prompt → granted starts recording', async () => {
    const { driver, session } = await newSession({ permission: 'undetermined', promptAnswer: 'granted' });
    assert.equal(await session.start(), true);
    assert.equal(driver.prompts, 1);
    assert.equal(session.snapshot().permission, 'granted');
    await session.cancel();
  });
  test('S5 prompt declined → failed with mic-permission-denied, microphone never started', async () => {
    const { driver, session } = await newSession({ permission: 'undetermined', promptAnswer: 'blocked' });
    assert.equal(await session.start(), false);
    const snap = session.snapshot();
    assert.equal(snap.state, 'failed');
    assert.equal(snap.error.code, 'mic-permission-denied');
    assert.equal(snap.permission, 'blocked');
    assert.equal(driver.starts, 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S6 already blocked (or restricted): no prompt, clear error', async () => {
    const { driver, session } = await newSession({ permission: 'blocked' });
    assert.equal(await session.start(), false);
    assert.equal(driver.prompts, 0);
    assert.equal(session.snapshot().error.code, 'mic-permission-denied');
    assert.match(session.snapshot().error.message, /Settings/);
  });
  test('S7 permission lookup failure → mic-unavailable', async () => {
    const { driver, session } = await newSession();
    driver.getPermission = async () => { throw new Error('no module'); };
    assert.equal(await session.start(), false);
    assert.equal(session.snapshot().error.code, 'mic-unavailable');
  });
  test('S8 permission is only requested when recording starts (refresh never prompts)', async () => {
    const { driver, session } = await newSession({ permission: 'undetermined' });
    assert.equal(await session.refreshPermission(), 'undetermined');
    assert.equal(driver.prompts, 0);
  });
  test('S9 Expo permission responses map to granted / undetermined / denied / blocked', () => {
    assert.equal(toMicPermission({ status: 'granted', granted: true, canAskAgain: true }), 'granted');
    assert.equal(toMicPermission({ status: 'undetermined', granted: false, canAskAgain: true }), 'undetermined');
    assert.equal(toMicPermission({ status: 'denied', granted: false, canAskAgain: true }), 'denied');
    assert.equal(toMicPermission({ status: 'denied', granted: false, canAskAgain: false }), 'blocked');
  });
});

describe('recording: limits and validation', () => {
  test('S10 auto-stop at 60 s keeps exactly 60 s (memory bounded)', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 61000, 0.3);
    await flush();
    const r = session.snapshot().result;
    assert.equal(session.snapshot().state, 'recorded');
    assert.equal(r.stopReason, 'limit');
    assert.equal(r.durationMs, 60000);
    assert.equal(r.pcm.byteLength, 1920000);
    assert.equal(driver.live, 0);
  });
  test('S11 wall-clock limit also stops a stream that under-delivers', async () => {
    const { clock, driver, session } = await newSession({}, { maxMs: 2000, stallMs: 5000 });
    await session.start();
    for (let i = 0; i < 25; i++) { driver.emit(50); clock.advance(100); }
    await flush();
    assert.equal(session.snapshot().state, 'recorded');
    assert.equal(session.snapshot().result.stopReason, 'limit');
  });
  test('S12 a recording shorter than 0.5 s fails as recording-empty', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 300, 0.3);
    await session.stop();
    assert.equal(session.snapshot().state, 'failed');
    assert.equal(session.snapshot().error.code, 'recording-empty');
    assert.equal(session.snapshot().result, null);
  });
  test('S13 stop with no audio at all fails as recording-empty', async () => {
    const { session } = await newSession();
    await session.start();
    await session.stop();
    assert.equal(session.snapshot().error.code, 'recording-empty');
  });
  test('S14 unexpected native format is discarded (recording-format) and the microphone released', async () => {
    const { driver, session } = await newSession();
    await session.start();
    driver.emit(100, 0.3, { sampleRate: 48000, channels: 1 });
    await flush();
    assert.equal(session.snapshot().state, 'failed');
    assert.equal(session.snapshot().error.code, 'recording-format');
    assert.match(session.snapshot().error.detail, /48000 Hz/);
    assert.equal(driver.live, 0);
  });
});

describe('recording: interruption, background and cancellation', () => {
  test('S15 stream that stops delivering (call, Siri) fails as recording-interrupted', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 1000, 0.3);
    clock.advance(1700);
    await flush();
    assert.equal(session.snapshot().state, 'failed');
    assert.equal(session.snapshot().error.code, 'recording-interrupted');
    assert.equal(driver.live, 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S16 microphone that never delivers audio fails after the first-buffer timeout', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    clock.advance(2900);
    assert.equal(session.snapshot().state, 'recording');
    clock.advance(200);
    await flush();
    assert.equal(session.snapshot().error.code, 'recording-interrupted');
    assert.equal(driver.live, 0);
  });
  test('S17 native start failure → recording-start-failed, nothing left running', async () => {
    const { driver, session } = await newSession();
    driver.failStart = true;
    assert.equal(await session.start(), false);
    assert.equal(session.snapshot().error.code, 'recording-start-failed');
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S18 going to the background stops and keeps the audio (reason: background)', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 2000, 0.3);
    session.handleAppState('inactive');
    assert.equal(session.snapshot().state, 'recording');
    session.handleAppState('background');
    await flush();
    assert.equal(session.snapshot().state, 'recorded');
    assert.equal(session.snapshot().result.stopReason, 'background');
    assert.equal(driver.live, 0);
  });
  test('S19 cancel discards the audio and releases the microphone', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 2000, 0.3);
    await session.cancel();
    assert.equal(session.snapshot().state, 'cancelled');
    assert.equal(session.snapshot().result, null);
    assert.equal(session.snapshot().capturedMs, 0);
    assert.equal(driver.live, 0);
    assert.equal(clock.active(), 0);
  });
  test('S20 cancel during the permission prompt: microphone never starts', async () => {
    const { driver, session } = await newSession({ permission: 'undetermined' });
    let release;
    driver.requestPermission = () => new Promise((r) => { release = () => r('granted'); });
    const started = session.start();
    await flush();
    await session.cancel();
    release();
    assert.equal(await started, false);
    assert.equal(driver.starts, 0);
    assert.equal(session.snapshot().state, 'cancelled');
  });
  test('S21 cancel while the microphone is starting: the late handle is stopped at once', async () => {
    const { driver, session } = await newSession({ deferStart: true });
    const started = session.start();
    await flush();
    assert.equal(session.snapshot().state, 'starting');
    await session.cancel();
    assert.equal(isMicrophoneBusy(), true, 'mic still owned until the native start settles');
    driver.pendingStart();
    assert.equal(await started, false);
    assert.equal(driver.live, 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S22 background during the permission prompt cancels', async () => {
    const { driver, session } = await newSession({ permission: 'undetermined' });
    let release;
    driver.requestPermission = () => new Promise((r) => { release = () => r('granted'); });
    const started = session.start();
    await flush();
    session.handleAppState('background');
    release();
    assert.equal(await started, false);
    assert.equal(session.snapshot().state, 'cancelled');
  });
});

describe('recording: duplicates, stale callbacks and cleanup', () => {
  test('S23 a second start while recording is refused and does not disturb the recording', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    feed(driver, clock, 1000, 0.3);
    assert.equal(await session.start(), false);
    assert.equal(driver.starts, 1);
    assert.equal(session.snapshot().capturedMs, 1000);
    await session.cancel();
  });
  test('S24 a second session cannot take the microphone while one is active', async () => {
    const a = await newSession();
    const b = await newSession();
    await a.session.start();
    assert.equal(await b.session.start(), false);
    assert.equal(b.driver.starts, 0);
    await a.session.cancel();
    assert.equal(await b.session.start(), true);
    await b.session.cancel();
  });
  test('S25 late chunks after stop or cancel are ignored', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    const onChunk = driver.onChunk;
    feed(driver, clock, 1000, 0.3);
    await session.stop();
    onChunk({ data: new ArrayBuffer(3200), sampleRate: 16000, channels: 1 });
    assert.equal(session.snapshot().result.durationMs, 1000);
    await session.start();
    onChunk({ data: new ArrayBuffer(3200), sampleRate: 16000, channels: 1 }); // from the previous attempt
    assert.equal(session.snapshot().capturedMs, 0);
    await session.cancel();
  });
  test('S26 repeated start/stop cycles release every microphone handle', async () => {
    const { clock, driver, session } = await newSession();
    for (let i = 0; i < 20; i++) {
      await session.start();
      feed(driver, clock, 600, 0.3);
      if (i % 3 === 0) await session.cancel();
      else await session.stop();
    }
    assert.equal(driver.starts, 20);
    assert.equal(driver.stops, 20);
    assert.equal(driver.live, 0);
    assert.equal(clock.active(), 0);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S27 a failing native stop still finishes the recording and frees the session', async () => {
    const { clock, driver, session } = await newSession();
    driver.stopFails = true;
    await session.start();
    feed(driver, clock, 1000, 0.3);
    await session.stop();
    assert.equal(session.snapshot().state, 'recorded');
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S28 dispose while recording (closing the voice sheet) cancels, releases and silences listeners', async () => {
    const { clock, driver, session } = await newSession();
    let calls = 0;
    session.subscribe(() => calls++);
    await session.start();
    feed(driver, clock, 1000, 0.3);
    await session.dispose();
    const before = calls;
    session.handleAppState('background');
    assert.equal(driver.live, 0);
    assert.equal(calls, before);
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S29 discard returns a finished session to idle; it does nothing while active', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    session.discard();
    assert.equal(session.snapshot().state, 'recording');
    feed(driver, clock, 1000, 0.3);
    await session.stop();
    session.discard();
    assert.equal(session.snapshot().state, 'idle');
    assert.equal(session.snapshot().result, null);
  });
  test('S30 cancel during a slow stop keeps the microphone locked until the native stop and session restore finish', async () => {
    const { clock, driver, session } = await newSession({ deferStop: true });
    await session.start();
    feed(driver, clock, 1000, 0.3);
    const stopping = session.stop();
    await flush();
    assert.equal(session.snapshot().state, 'stopping');
    await Promise.race([session.cancel(), flush()]);
    assert.equal(session.snapshot().state, 'cancelled');
    assert.equal(isMicrophoneBusy(), true, 'still locked while the native stop is pending');
    const other = await newSession();
    assert.equal(await other.session.start(), false, 'a new recording cannot overlap the old teardown');
    assert.equal(other.driver.starts, 0);
    driver.pendingStop();
    await stopping;
    await session.settled();
    assert.equal(driver.live, 0);
    assert.equal(isMicrophoneBusy(), false);
    assert.equal(await other.session.start(), true);
    await other.session.cancel();
  });
  test('S31 a failure keeps the lock until its native release finishes, then frees it', async () => {
    const { clock, driver, session } = await newSession({ deferStop: true });
    await session.start();
    feed(driver, clock, 1000, 0.3);
    clock.advance(1700); // stall → recording-interrupted
    await flush();
    assert.equal(session.snapshot().error.code, 'recording-interrupted');
    assert.equal(isMicrophoneBusy(), true);
    driver.pendingStop();
    await session.settled();
    assert.equal(isMicrophoneBusy(), false);
  });
  test('S32 a throwing listener does not break capture', async () => {
    const { clock, driver, session } = await newSession();
    session.subscribe(() => { throw new Error('render failed'); });
    await session.start();
    feed(driver, clock, 1000, 0.3);
    await session.stop();
    assert.equal(session.snapshot().state, 'recorded');
    assert.equal(driver.live, 0);
  });
});

describe('recording: waveform levels and startup (Milestone 3)', () => {
  test('S33 waveform levels come from captured audio: loud > quiet, silence = 0, history bounded', async () => {
    const { clock, driver, session } = await newSession();
    await session.start();
    driver.emit(100, 0.6);
    const loud = session.snapshot().levels;
    assert.equal(loud.length, 4);
    driver.emit(100, 0.01);
    const quiet = session.snapshot().levels.slice(-4);
    assert.ok(Math.min(...loud) > Math.max(...quiet));
    driver.emit(100, 0);
    assert.deepEqual(session.snapshot().levels.slice(-4), [0, 0, 0, 0]);
    feed(driver, clock, 3000, 0.3);
    assert.equal(session.snapshot().levels.length, LEVEL_HISTORY);
    await session.stop();
    assert.deepEqual(session.snapshot().levels, [], 'no waveform once stopped');
  });
  test('S34 chunkMeterLevels splits a buffer into equal windows', () => {
    const bytes = new Uint8Array(3200);
    const v = new DataView(bytes.buffer);
    for (let i = 800; i < 1600; i++) v.setInt16(i * 2, 16000, true);
    const levels = chunkMeterLevels(bytes, 4);
    assert.equal(levels.length, 4);
    assert.equal(levels[0], 0);
    assert.ok(levels[2] > 0.8 && levels[3] > 0.8);
    assert.deepEqual(chunkMeterLevels(new Uint8Array(0), 4), []);
  });
  test('S35 a native start that never answers fails in time but keeps the microphone locked until it settles', async () => {
    const clock = manualClock();
    const driver = fakeDriver({ deferStart: true });
    const session = new RecordingSession(driver, { startTimeoutMs: 20 }, clock);
    const started = session.start();
    await waitFor(() => session.snapshot().state !== 'requesting-permission' && session.snapshot().state !== 'starting', 'the start timeout to fire');
    assert.equal(session.snapshot().state, 'failed');
    assert.equal(session.snapshot().error.code, 'recording-start-failed');
    assert.equal(isMicrophoneBusy(), true, 'native start may still be live');
    assert.equal(await whenMicrophoneFree(10), false);
    const freed = whenMicrophoneFree(1000);
    driver.pendingStart();
    assert.equal(await started, false);
    assert.equal(await freed, true);
    assert.equal(driver.live, 0, 'the late microphone handle is stopped');
  });
  test('S36 whenMicrophoneFree resolves immediately when nothing holds the microphone', async () => {
    assert.equal(isMicrophoneBusy(), false);
    assert.equal(await whenMicrophoneFree(1), true);
  });
});
