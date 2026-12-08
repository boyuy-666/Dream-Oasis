// Milestone 3.1: app language preference, localized voice strings, formatting, waveform shaping,
// and the download sync between ModelSetup and the ModelManager (LO, ST, FM, WV, DS).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { APP_LOCALES, APP_LOCALE_KEY, parseAppLocale, loadAppLocale, saveAppLocale, createLocalePersistence } = require('@/i18n/locale');
const { VOICE_STRINGS, voiceStrings } = require('@/i18n/voiceStrings');
const { formatStorage, formatClock } = require('@/i18n/format');
const { VOICE_LANGUAGE_KEY } = require('@/voice/preferences');
const { VOICE_ERROR_MESSAGES } = require('@/voice/errors');
const { shapeWaveform, barsAdded, WAVEFORM_BARS, NOISE_FLOOR } = require('@/voice/ui/waveformShape');
const { ModelManager } = require('@/voice/models/modelManager');
const { ModelSetup } = require('@/voice/flow/modelSetup');
const { VoiceFlow } = require('@/voice/flow/voiceFlow');
const { fakeModelFs } = require('../helpers/fakes');
const { waitFor } = require('../helpers/async');
const { memoryStorage } = require('../helpers/storage');

const CJK = /[一-鿿]/;

describe('app language preference', () => {
  test('LO1 two UI locales, each named in its own language; unknown values rejected', () => {
    assert.deepEqual(APP_LOCALES.map((l) => [l.id, l.nativeName]), [['en', 'English'], ['zh-Hans', '简体中文']]);
    assert.equal(parseAppLocale('zh-Hans'), 'zh-Hans');
    assert.equal(parseAppLocale('fr'), null);
    assert.equal(parseAppLocale(null), null);
  });
  // Milestone 3.2 changed these requirements: English is the default, the device language is
  // never followed, and the UI language no longer sets the speech-recognition language.
  test('LO2 English is the default regardless of the device language; nothing is written on first launch', async () => {
    const storage = memoryStorage();
    assert.equal(await loadAppLocale(storage, 'zh-Hans-CN'), 'en', 'a device-language argument is ignored');
    assert.equal(storage.map.size, 0);
    const mod = require('@/i18n/locale');
    assert.equal(mod.localeFromTag, undefined, 'no device-language mapping is exported');
    assert.equal(mod.deviceLanguageTag, undefined, 'the device language is not read');
  });
  test('LO3 an existing valid preference is kept (migration from Milestone 3.1); the legacy speech key is left alone', async () => {
    const storage = memoryStorage();
    storage.map.set(APP_LOCALE_KEY, 'zh-Hans');
    storage.map.set(VOICE_LANGUAGE_KEY, 'en');
    assert.equal(await loadAppLocale(storage), 'zh-Hans');
    assert.equal(storage.map.get(APP_LOCALE_KEY), 'zh-Hans');
    assert.equal(storage.map.get(VOICE_LANGUAGE_KEY), 'en');
  });
  test('LO4 a stored English choice stays English', async () => {
    const storage = memoryStorage();
    storage.map.set(APP_LOCALE_KEY, 'en');
    assert.equal(await loadAppLocale(storage), 'en');
  });
  test('LO5 choosing a UI language persists it under the same key and never touches speech recognition', async () => {
    const storage = memoryStorage();
    await saveAppLocale(storage, 'zh-Hans');
    assert.equal(storage.map.get(APP_LOCALE_KEY), 'zh-Hans');
    assert.equal(storage.map.has(VOICE_LANGUAGE_KEY), false);
    await saveAppLocale(storage, 'en');
    assert.equal(storage.map.get(APP_LOCALE_KEY), 'en');
    assert.equal(storage.map.has(VOICE_LANGUAGE_KEY), false);
    assert.equal(APP_LOCALE_KEY, 'dream-oasis:app-locale:v1', 'existing key kept');
  });
  test('LO6 unreadable or corrupt storage falls back to English without throwing', async () => {
    const broken = { getItem: async () => { throw new Error('disk'); }, setItem: async () => { throw new Error('disk'); } };
    assert.equal(await loadAppLocale(broken), 'en');
    const corrupt = memoryStorage();
    corrupt.map.set(APP_LOCALE_KEY, 'klingon');
    assert.equal(await loadAppLocale(corrupt), 'en');
    await saveAppLocale(broken, 'zh-Hans');
  });
  // Changed in the Milestone 3.2 final review: production recognition is no longer configurable at
  // all (previously an explicit `recognitionLanguage` was honoured); a passed language is ignored.
  test('LO7 UI language and speech recognition are independent: the voice flow always requests automatic detection', () => {
    const make = (extra) => new VoiceFlow({
      setup: { check: async () => ({ kind: 'needs-download', reason: 'missing' }), snapshot: () => ({ kind: 'needs-download', reason: 'missing' }), subscribe: () => () => {} },
      manager: {}, engine: { isAvailable: () => true, isLoaded: () => false, loadedModelId: () => null, release: async () => {} },
      store: { cleanup: () => 0 }, whenMicrophoneFree: async () => true, modelId: 'small-q5_1', createSession: () => { throw new Error('unused'); },
      ...extra,
    });
    assert.equal(make({}).snapshot().language, 'auto', 'production default');
    assert.equal(make({ recognitionLanguage: 'zh', threads: 8 }).snapshot().language, 'auto', 'no caller can fix a language');
    assert.equal(require('@/i18n/locale').speechLanguageForLocale, undefined, 'no UI-locale → speech mapping exists any more');
  });
  test('LO8 rapid switching: writes are ordered and the latest choice always wins (no stale overwrite)', async () => {
    const order = [];
    const gates = [];
    const slow = {
      setItem: (k, v) => new Promise((resolve) => { order.push(v); gates.push(() => { slow.value = v; resolve(); }); }),
      value: null,
    };
    const persist = createLocalePersistence(slow);
    persist.select('zh-Hans');
    persist.select('en');
    persist.select('zh-Hans');
    persist.select('en');
    const last = persist.select('zh-Hans');
    await waitFor(() => gates.length === 1, 'the first write to start');
    gates.shift()();
    await waitFor(() => gates.length === 1 || order.length === 1, 'the next write (if any)');
    while (gates.length) gates.shift()();
    await last;
    assert.equal(slow.value, 'zh-Hans');
    assert.ok(order.length <= 2, `superseded selections are skipped (${order.join(',')})`);
    assert.equal(order.at(-1), 'zh-Hans');
  });
  test('LO9 a write already in flight cannot land after a newer selection', async () => {
    const writes = [];
    let release;
    const storage = { setItem: (k, v) => new Promise((resolve) => { writes.push(v); release = () => resolve(); }), };
    const persist = createLocalePersistence(storage);
    const first = persist.select('zh-Hans');
    await waitFor(() => writes.length === 1, 'zh-Hans write in flight');
    const second = persist.select('en');
    assert.equal(writes.length, 1, 'the newer write waits for the one in flight');
    release();
    await first;
    await waitFor(() => writes.length === 2, 'the newer write');
    release();
    await second;
    assert.deepEqual(writes, ['zh-Hans', 'en']);
  });
});

describe('localized voice strings', () => {
  const locales = Object.keys(VOICE_STRINGS);
  const sampleArgs = { download: ['190 MB'], available: ['69.2 GB'], progress: ['95 MB', '190 MB'], needsSpace: ['257 MB', '120 MB'], upTo: [60], stopsIn: [9], timerA11y: [3], error: ['download-failed'] };
  const render = (strings, key) => {
    const v = strings[key];
    return typeof v === 'function' ? v(...(sampleArgs[key] ?? [])) : v;
  };
  test('ST1 every locale defines every string (non-empty), with the same keys', () => {
    assert.deepEqual(locales.sort(), ['en', 'zh-Hans']);
    const keys = Object.keys(VOICE_STRINGS.en).sort();
    for (const l of locales) {
      assert.deepEqual(Object.keys(VOICE_STRINGS[l]).sort(), keys, l);
      for (const k of keys) assert.ok(String(render(VOICE_STRINGS[l], k)).trim().length > 0, `${l}.${k}`);
    }
  });
  test('ST2 Simplified Chinese strings are actually Chinese (all prose keys contain CJK)', () => {
    const zh = VOICE_STRINGS['zh-Hans'];
    for (const k of Object.keys(zh)) {
      const text = String(render(zh, k));
      if (/^[\d\s.:·/MBG<>—]+$/.test(text.replace(/\d+(\.\d+)?\s?(MB|GB)/g, ''))) continue; // pure numbers/units
      assert.match(text, CJK, `zh-Hans.${k} = ${text}`);
    }
  });
  test('ST3 the approved first-use copy; no hard-coded recognition languages in setup text', () => {
    const en = voiceStrings('en');
    assert.equal(en.setupTitle, 'Enable voice recording');
    assert.equal(en.setupBody, 'Turn your spoken dreams into words, privately on your device. Works offline after setup.');
    assert.equal(en.download('190 MB'), 'Download · 190 MB');
    assert.equal(en.maybeLater, 'Maybe later');
    const setupKeys = ['setupTitle', 'setupTitleAgain', 'setupBody', 'setupEvicted', 'setupDamaged', 'setupNote', 'readyTitle', 'readyBody', 'downloadingTitle', 'downloadingBody'];
    for (const l of locales) {
      for (const k of setupKeys) {
        assert.doesNotMatch(String(render(VOICE_STRINGS[l], k)), /English|Mandarin|Chinese|英语|英文|普通话|中文|汉语/, `${l}.${k}`);
      }
    }
  });
  test('ST4 every error code has a localized message in each locale (no English fallback text in Chinese)', () => {
    for (const code of Object.keys(VOICE_ERROR_MESSAGES)) {
      assert.ok(voiceStrings('en').error(code).length > 5, code);
      assert.match(voiceStrings('zh-Hans').error(code), CJK, code);
    }
    assert.match(voiceStrings('en').error('mic-permission-denied'), /Settings/);
    assert.match(voiceStrings('zh-Hans').error('mic-permission-denied'), /设置/);
  });
  test('ST5 accessibility labels and the Speak entry point are localized', () => {
    assert.equal(voiceStrings('en').speak, 'Speak');
    assert.equal(voiceStrings('zh-Hans').speak, '语音');
    for (const k of ['closeA11y', 'speakA11y', 'speakHint', 'levelA11y', 'progressA11y', 'addedAnnouncement']) {
      assert.match(VOICE_STRINGS['zh-Hans'][k], CJK, k);
      assert.notEqual(VOICE_STRINGS['zh-Hans'][k], VOICE_STRINGS.en[k]);
    }
    assert.equal(voiceStrings('en').timerA11y(3), '3 seconds recorded');
    assert.equal(voiceStrings('zh-Hans').timerA11y(3), '已录制 3 秒');
  });
  test('ST6 privacy notice accurately says on-device and not uploaded, in both languages', () => {
    assert.match(voiceStrings('en').privacy, /iPhone/);
    assert.match(voiceStrings('en').privacy, /Nothing is uploaded/);
    assert.match(voiceStrings('zh-Hans').privacy, /iPhone/);
    assert.match(voiceStrings('zh-Hans').privacy, /不会上传/);
  });
});

describe('formatting', () => {
  test('FM1 storage: GB with one decimal above 1 GB, whole MB below (never "69222 MB")', () => {
    assert.equal(formatStorage(69_222_000_000), '69.2 GB');
    assert.equal(formatStorage(190_085_487), '190 MB');
    assert.equal(formatStorage(1_000_000_000), '1.0 GB');
    assert.equal(formatStorage(47_521_372), '48 MB');
    assert.equal(formatStorage(300_000), '<1 MB');
    assert.equal(formatStorage(-1), '—');
    assert.equal(formatStorage(69_222_000_000, 'zh-Hans'), '69.2 GB');
  });
  test('FM2 recording timer is MM:SS', () => {
    assert.equal(formatClock(0), '00:00');
    assert.equal(formatClock(1_400), '00:01');
    assert.equal(formatClock(59_999), '00:59');
    assert.equal(formatClock(60_000), '01:00');
    assert.equal(formatClock(-5), '00:00');
    assert.equal(formatClock(NaN), '00:00');
  });
});

describe('waveform shaping', () => {
  test('WV1 always 32 bars, newest last; empty history is flat', () => {
    assert.equal(WAVEFORM_BARS, 32);
    const flat = shapeWaveform([]);
    assert.equal(flat.length, 32);
    assert.ok(flat.every((v) => v === 0));
  });
  test('WV2 silence and room noise (at or below the floor) settle to a flat baseline', () => {
    assert.ok(shapeWaveform(new Array(64).fill(NOISE_FLOOR)).every((v) => v === 0));
    assert.ok(shapeWaveform(new Array(64).fill(0.05)).every((v) => v === 0));
  });
  test('WV3 driven by the measured levels: louder input → taller bars, monotonic', () => {
    const heights = [0.2, 0.4, 0.6, 0.8, 1].map((l) => shapeWaveform(new Array(64).fill(l))[16]);
    for (let i = 1; i < heights.length; i++) assert.ok(heights[i] > heights[i - 1]);
    assert.equal(shapeWaveform(new Array(64).fill(1))[16], 1);
    assert.ok(heights[1] > 0.4 - NOISE_FLOOR, 'expressive: mid levels use more of the height');
  });
  test('WV4 a single loud moment shows at the right end and is softened, not invented elsewhere', () => {
    const levels = [...new Array(62).fill(0), 0.9, 0.9];
    const bars = shapeWaveform(levels);
    assert.ok(bars[31] > 0.5);
    assert.ok(bars[30] > 0 && bars[30] < bars[31], 'neighbour softened');
    assert.ok(bars.slice(0, 29).every((v) => v === 0), 'no movement without sound');
  });
  test('WV5 bars added per update come from captured audio time (50 ms per bar)', () => {
    assert.equal(barsAdded(1000, 1100), 2);
    assert.equal(barsAdded(1000, 1000), 0);
    assert.equal(barsAdded(2000, 1000), 0);
    assert.equal(barsAdded(0, 60_000), 32);
  });
});

describe('Download sync: a download started outside ModelSetup', () => {
  test('DS1 a download started elsewhere is mirrored with real progress and becomes ready without a re-check', async () => {
    const fs = fakeModelFs();
    fs.holdDownload = true;
    const manager = new ModelManager(fs);
    const setup = new ModelSetup(manager, 'small-q5_1');
    assert.equal((await setup.check()).kind, 'needs-download');
    const lab = manager.download('small-q5_1'); // started directly on the manager, not through this setup
    await fs.whenHeld();
    assert.equal(setup.snapshot().kind, 'downloading');
    assert.equal(setup.snapshot().bytesWritten, Math.round(190085487 / 2));
    setup.startDownload(); // tapping Download in the sheet meanwhile: no error, no second download
    assert.equal(setup.snapshot().kind, 'downloading');
    fs.release();
    await lab.promise;
    await waitFor(() => setup.snapshot().kind === 'ready', 'setup to follow the finished download');
    assert.equal(fs.log.filter((l) => l.startsWith('dl ')).length, 1);
  });
  test('DS2 whenHeld() is bounded: it rejects instead of hanging when no download is held', async () => {
    const fs = fakeModelFs();
    await assert.rejects(fs.whenHeld(20), /did not reach its hold point within 20 ms/);
  });
});
