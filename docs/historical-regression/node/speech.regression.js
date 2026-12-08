// Loads real TS sources (with the @/ alias) and tests the Edit Dream data logic.
const fs = require('fs'), path = require('path'), Module = require('module');
const root = process.cwd(), ts = require(root + '/node_modules/typescript');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  if (req.startsWith('@/')) {
    const base = path.join(root, 'src', req.slice(2));
    for (const ext of ['.ts', '.tsx']) if (fs.existsSync(base + ext)) return base + ext;
  }
  return origResolve.call(this, req, parent, ...rest);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (m, file) => {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  m._compile(out, file);
};
const { toSpeechError } = require(root + '/src/speech/speechErrors.ts');
const { normalizeSpeechLevel } = require(root + '/src/speech/speechLevel.ts');
const { resolveSpeechLocale, DREAM_SPEECH_LOCALES } = require(root + '/src/speech/speechLocales.ts');
const { createSpeechRecognizer, buildStartOptions, SpeechUnavailableError } = require(root + '/src/speech/speechSession.ts');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function fakeNative(opts = {}) {
  const listeners = new Map(); const calls = [];
  const m = { calls, listeners,
    start(o) { calls.push(['start', o]); if (opts.throwOnStart) throw new Error('boom'); },
    stop() { calls.push(['stop']); }, abort() { calls.push(['abort']); },
    addListener(name, fn) { const set = listeners.get(name) || new Set(); set.add(fn); listeners.set(name, set); return { remove: () => set.delete(fn) }; },
    emit(name, payload) { for (const fn of [...(listeners.get(name) || [])]) fn(payload); },
    count() { let n = 0; for (const s of listeners.values()) n += s.size; return n; },
    async getPermissionsAsync() { calls.push(['getPerm']); return opts.perm || { granted: false, status: 'undetermined', canAskAgain: true }; },
    async requestPermissionsAsync() { calls.push(['reqPerm']); return { granted: true, status: 'granted', canAskAgain: true }; },
    async getSupportedLocales() { return { locales: opts.locales || ['en-US', 'en-GB', 'zh-CN', 'zh-TW', 'zh-HK', 'yue-CN'], installedLocales: [] }; },
    isRecognitionAvailable() { return opts.available ?? true; },
    supportsOnDeviceRecognition() { return opts.onDevice ?? true; } };
  return m;
}

(async () => {
  // ---------- errors ----------
  ok(toSpeechError('not-allowed').kind === 'permission' && !toSpeechError('not-allowed').recoverable, 'E1 permission error is not recoverable by retrying');
  ok(toSpeechError('language-not-supported').kind === 'language' && toSpeechError('network').recoverable, 'E2 language / network mapped');
  ok(['no-speech', 'speech-timeout', 'nomatch'].every((c) => toSpeechError(c).kind === 'no-speech'), 'E3 silence variants -> no-speech');
  ok(toSpeechError('interrupted').kind === 'interrupted' && toSpeechError('busy').kind === 'busy' && toSpeechError('audio-capture').kind === 'audio', 'E4 interruption / busy / audio mapped');
  ok(toSpeechError('weird').kind === 'unknown' && toSpeechError(undefined).code === 'unknown', 'E5 unknown codes are safe');

  // ---------- levels ----------
  ok(normalizeSpeechLevel(-2) === 0 && normalizeSpeechLevel(0) === 0 && normalizeSpeechLevel(5) === 0.5 && normalizeSpeechLevel(10) === 1 && normalizeSpeechLevel(42) === 1, 'L1 native -2..10 -> 0..1, inaudible = 0');
  ok(normalizeSpeechLevel(NaN) === 0 && normalizeSpeechLevel('7') === 0 && normalizeSpeechLevel(undefined) === 0, 'L2 junk values -> 0');

  // ---------- locales ----------
  const ios = ['en-US', 'en-GB', 'zh-CN', 'zh-TW', 'zh-HK', 'yue-CN', 'fr-FR'];
  ok(eq(DREAM_SPEECH_LOCALES.map((l) => l.id), ['en-US', 'zh-CN']), 'C1 planned locales: en-US, zh-CN');
  ok(resolveSpeechLocale('en-US', ios) === 'en-US' && resolveSpeechLocale('en_us', ios) === 'en-US', 'C2 exact / underscore / case match returns the device id');
  ok(resolveSpeechLocale('zh-Hans-CN', ios) === 'zh-CN' && resolveSpeechLocale('cmn-Hans-CN', ios) === 'zh-CN' && resolveSpeechLocale('zh', ios) === 'zh-CN', 'C3 Mandarin (Simplified) aliases -> zh-CN');
  ok(resolveSpeechLocale('zh-Hant-TW', ios) === 'zh-TW', 'C4 Mandarin (Traditional) -> zh-TW');
  ok(resolveSpeechLocale('zh-CN', ['zh-HK', 'yue-CN', 'en-US']) === null, 'C5 never falls back from Mandarin to Cantonese');
  ok(resolveSpeechLocale('en-AU', ['en-GB', 'zh-CN']) === 'en-GB' && resolveSpeechLocale('en-US', ['zh-CN']) === null, 'C6 English region fallback; null when unsupported');

  // ---------- start options ----------
  const so = buildStartOptions({ locale: 'zh-CN', preferOnDevice: true, levels: true, contextualStrings: ['Ann'] });
  ok(so.lang === 'zh-CN' && so.interimResults && so.continuous && so.addsPunctuation && so.requiresOnDeviceRecognition && so.iosTaskHint === 'dictation', 'O1 dictation options');
  ok(eq(so.volumeChangeEventOptions, { enabled: true, intervalMillis: 100 }) && eq(so.contextualStrings, ['Ann']), 'O2 real level metering opt-in + contextual strings');
  ok(buildStartOptions({ locale: 'en-US' }).volumeChangeEventOptions === undefined && buildStartOptions({ locale: 'en-US' }).requiresOnDeviceRecognition === false, 'O3 defaults: no metering, on-device not forced');

  // ---------- recognizer without native module (Expo Go) ----------
  let loads = 0;
  const goRec = createSpeechRecognizer(() => { loads++; return null; }, () => 'expo-go');
  ok(loads === 0, 'R1 creating the recognizer does not touch the native module');
  ok(eq(goRec.getAvailability(), { status: 'unavailable', reason: 'expo-go' }), 'R2 Expo Go reports unavailable: expo-go');
  ok((await goRec.getPermission()).status === 'unavailable' && (await goRec.requestPermission()).status === 'unavailable' && eq(await goRec.getSupportedLocales(), []), 'R3 permission/locale calls are safe without the module');
  let threw = null; try { goRec.start({ locale: 'en-US' }); } catch (e) { threw = e; }
  ok(threw instanceof SpeechUnavailableError && threw.reason === 'expo-go', 'R4 start throws a typed error in Expo Go');
  const throwingLoad = createSpeechRecognizer(() => { throw new Error('Cannot find native module'); }, () => 'native-missing');
  ok(eq(throwingLoad.getAvailability(), { status: 'unavailable', reason: 'native-missing' }), 'R5 a throwing loader is treated as missing');

  // ---------- recognizer with fake native ----------
  const n = fakeNative();
  const rec = createSpeechRecognizer(() => n, () => 'native-missing');
  ok(eq(rec.getAvailability(), { status: 'available', defaultLocaleOnDevice: true }), 'N1 available');
  ok(eq(createSpeechRecognizer(() => fakeNative({ available: false }), () => 'native-missing').getAvailability(), { status: 'recognizer-unavailable' }), 'N2 Siri & Dictation off -> recognizer-unavailable');
  ok((await rec.getPermission()).status === 'undetermined' && !n.calls.some((c) => c[0] === 'reqPerm'), 'N3 getPermission never prompts');
  ok((await rec.requestPermission()).status === 'granted', 'N4 requestPermission prompts on demand');
  ok((await createSpeechRecognizer(() => fakeNative({ perm: { granted: false, status: 'denied', canAskAgain: false, restricted: true } }), () => 'native-missing').getPermission()).status === 'restricted', 'N5 restricted (Screen Time / MDM)');
  ok((await rec.resolveLocale('zh-Hans-CN')) === 'zh-CN', 'N6 resolveLocale uses device locales');
  ok(!n.calls.some((c) => c[0] === 'start'), 'N7 microphone never started without an explicit start()');

  const got = { partial: [], final: [], levels: [], errors: [], start: 0, end: 0 };
  const s = rec.start({ locale: 'en-US', levels: true }, {
    onStart: () => got.start++, onPartial: (t) => got.partial.push(t), onFinal: (t) => got.final.push(t),
    onLevel: (l) => got.levels.push(l), onError: (e) => got.errors.push(e.kind), onEnd: () => got.end++ });
  ok(n.calls.filter((c) => c[0] === 'start').length === 1 && rec.isListening() && s.active, 'S1 start() starts exactly one native session');
  let busy = null; try { rec.start({ locale: 'en-US' }); } catch (e) { busy = e; }
  ok(busy && busy.reason === 'session-active', 'S2 a second concurrent session is refused');
  n.emit('start', null);
  n.emit('result', { isFinal: false, results: [{ transcript: 'I was' }] });
  n.emit('result', { isFinal: false, results: [{ transcript: 'I was flying' }] });
  n.emit('result', { isFinal: true, results: [{ transcript: 'I was flying.' }] });
  n.emit('volumechange', { value: 5 }); n.emit('volumechange', { value: -2 });
  ok(got.start === 1 && eq(got.partial, ['I was', 'I was flying']) && eq(got.final, ['I was flying.']), 'S3 interim and final results delivered');
  ok(eq(got.levels, [0.5, 0]), 'S4 real levels normalised to 0..1');
  n.emit('error', { error: 'aborted', message: '' }); n.emit('error', { error: 'network', message: '' });
  ok(eq(got.errors, ['network']), 'S5 user abort is not reported as an error; network is');
  s.stop();
  ok(n.calls.some((c) => c[0] === 'stop') && s.active, 'S6 stop() asks native to stop; session ends on the native end event');
  n.emit('end', null);
  ok(got.end === 1 && !s.active && !rec.isListening() && n.count() === 0, 'S7 end releases every listener');
  s.stop(); s.abort();
  ok(n.calls.filter((c) => c[0] === 'stop').length === 1 && !n.calls.some((c) => c[0] === 'abort'), 'S8 stop/abort after end are no-ops');
  n.emit('result', { isFinal: true, results: [{ transcript: 'late' }] });
  ok(got.final.length === 1, 'S9 late events after end are ignored');

  const s2 = rec.start({ locale: 'zh-CN' }, {});
  ok(s2.active && n.count() === 5, 'S10 a new session can start after the previous ended (no level listener when not requested)');
  s2.abort(); n.emit('end', null);
  ok(!rec.isListening() && n.count() === 0, 'S11 abort -> end releases listeners');

  const nt = fakeNative({ throwOnStart: true }); const recT = createSpeechRecognizer(() => nt, () => 'native-missing');
  let startErr = null; try { recT.start({ locale: 'en-US' }); } catch (e) { startErr = e; }
  ok(startErr && !recT.isListening() && nt.count() === 0, 'S12 a native start failure cleans up and allows a retry');

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
