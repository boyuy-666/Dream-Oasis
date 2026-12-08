// Milestone 3.2 final: Traditional → Simplified conversion of Chinese transcripts (SC), with the
// real opencc-js 1.4.2 `t2cn` build, and the fixed production recognition settings (WR).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { repo } = require('../helpers/register');

const { presentTranscript, shouldConvertToSimplified, traditionalToSimplified } = require('@/voice/scriptConversion');
const { addDictationToForm } = require('@/voice/transcript');
const { ModelManager } = require('@/voice/models/modelManager');
const { ModelSetup } = require('@/voice/flow/modelSetup');
const { VoiceFlow, voiceTeardownSettled, PRODUCTION_RECOGNITION, VOICE_THREADS } = require('@/voice/flow/voiceFlow');
const { RecordingSession, whenMicrophoneFree } = require('@/voice/audio/recordingSession');
const { RecordingStore } = require('@/voice/audio/recordingFiles');
const { fakeModelFs, fakeRecordingFs, fakeDriver, fakeEngine } = require('../helpers/fakes');
const { waitFor } = require('../helpers/async');

const TRADITIONAL = '我夢見了一座圖書館，裡面的書都在飛。';
const SIMPLIFIED = '我梦见了一座图书馆，里面的书都在飞。';
const JAPANESE = '夢の中で図書館にいた。';

describe('Script conversion (pure)', () => {
  test('SC1 Traditional Chinese becomes Simplified', () => {
    assert.deepEqual(presentTranscript(TRADITIONAL, 'zh'), { text: SIMPLIFIED, conversion: 'converted' });
    assert.equal(presentTranscript('著急地嘆息，一隻貓發現了台灣的乾燥頭髮。', 'zh').text, '着急地叹息，一只猫发现了台湾的干燥头发。');
  });
  test('SC2 Simplified Chinese is left as it is', () => {
    assert.deepEqual(presentTranscript(SIMPLIFIED, 'zh'), { text: SIMPLIFIED, conversion: 'unchanged' });
    assert.equal(presentTranscript('干杯，我的皇后', 'zh').text, '干杯，我的皇后');
  });
  test('SC3 English and other languages pass through unchanged', () => {
    const english = 'I dreamed of a garden at night.';
    assert.deepEqual(presentTranscript(english, 'en'), { text: english, conversion: 'skipped' });
    assert.deepEqual(presentTranscript('Je rêvais d’un jardin.', 'fr'), { text: 'Je rêvais d’un jardin.', conversion: 'skipped' });
    // Even if Whisper wrongly reports Chinese, Latin text is not changed.
    assert.deepEqual(presentTranscript(english, 'zh'), { text: english, conversion: 'unchanged' });
    assert.equal(presentTranscript('', 'zh').conversion, 'unchanged');
  });
  test('SC4 Japanese (kana or detected "ja") and Korean are never converted — kanji keep their forms', () => {
    assert.deepEqual(presentTranscript(JAPANESE, 'ja'), { text: JAPANESE, conversion: 'skipped' });
    assert.deepEqual(presentTranscript(JAPANESE, 'zh'), { text: JAPANESE, conversion: 'skipped' }, 'kana present: Japanese even if detected as Chinese');
    assert.deepEqual(presentTranscript('図書館', 'ja'), { text: '図書館', conversion: 'skipped' }, 'kanji-only Japanese detected as ja');
    assert.deepEqual(presentTranscript('꿈속에서 도서관에 있었다', 'ko'), { text: '꿈속에서 도서관에 있었다', conversion: 'skipped' });
    assert.equal(presentTranscript('圖書館에서 꿈', 'zh').conversion, 'skipped', 'Hangul present: Korean');
    assert.equal(shouldConvertToSimplified('ZH', TRADITIONAL), true);
    assert.equal(shouldConvertToSimplified('zh-TW', TRADITIONAL), true);
    assert.equal(shouldConvertToSimplified(null, TRADITIONAL), false);
    assert.equal(shouldConvertToSimplified('auto', TRADITIONAL), false);
  });
  test('SC5 mixed Chinese and English: only the Chinese characters change; words are never replaced', () => {
    assert.equal(presentTranscript('我在 Starbucks 喝咖啡，然後坐計程車回家。', 'zh').text, '我在 Starbucks 喝咖啡，然后坐计程车回家。');
    assert.equal(presentTranscript('後來我們去了軟體公司 OK', 'zh').text, '后来我们去了软体公司 OK', 'no vocabulary substitution (软体 stays)');
  });
  test('SC6 a failing converter keeps the original transcript', () => {
    const boom = () => () => { throw new Error('dictionary'); };
    assert.deepEqual(presentTranscript(TRADITIONAL, 'zh', boom), { text: TRADITIONAL, conversion: 'failed' });
    assert.deepEqual(presentTranscript(TRADITIONAL, 'zh', () => { throw new Error('cannot build'); }), { text: TRADITIONAL, conversion: 'failed' });
    assert.deepEqual(presentTranscript(TRADITIONAL, 'zh', () => () => ''), { text: TRADITIONAL, conversion: 'failed' });
    assert.deepEqual(presentTranscript(TRADITIONAL, 'zh', () => () => undefined), { text: TRADITIONAL, conversion: 'failed' });
  });
  test('SC7 the converter is built once, works offline and is independent of the UI language', () => {
    assert.equal(traditionalToSimplified(), traditionalToSimplified());
    const src = fs.readFileSync(repo('src', 'voice', 'scriptConversion.ts'), 'utf8');
    assert.match(src, /from 'opencc-js\/t2cn'/, 'smallest Traditional → Simplified entry');
    assert.doesNotMatch(src, /localeStore|useI18n|i18n\/locale|fetch\(|http/, 'no UI language, no network');
    const pkg = JSON.parse(fs.readFileSync(repo('package.json'), 'utf8'));
    assert.equal(pkg.dependencies['opencc-js'], '1.4.2', 'pinned exactly');
    assert.ok(fs.existsSync(repo('THIRD_PARTY_NOTICES.md')));
  });
});

async function world(engineOptions, flowExtra = {}) {
  const manager = new ModelManager(fakeModelFs());
  await manager.download('small-q5_1').promise;
  const setup = new ModelSetup(manager, 'small-q5_1');
  const engine = fakeEngine(engineOptions);
  const recFs = fakeRecordingFs();
  const driver = fakeDriver();
  const flow = new VoiceFlow({
    setup, manager, engine, store: new RecordingStore(recFs), whenMicrophoneFree, modelId: 'small-q5_1',
    createSession: () => new RecordingSession(driver, { stallMs: 60000, firstChunkMs: 60000 }),
    ...flowExtra,
  });
  return { flow, engine, driver };
}
const view = (w) => w.flow.snapshot().view;
async function review(w) {
  await w.flow.open();
  await waitFor(() => view(w).step === 'recording' && view(w).rec.state === 'recording', 'recording');
  for (let t = 0; t < 1500; t += 100) w.driver.emit(100, 0.3);
  w.flow.finishRecording();
  await waitFor(() => view(w).step === 'review', `review (now ${view(w).step})`);
  return view(w);
}
async function done(w) {
  await w.flow.dispose();
  await voiceTeardownSettled(2000);
}

describe('Script conversion in the voice flow', () => {
  test('SC8 a Chinese transcript is presented in Simplified characters; the raw Whisper output is kept', async () => {
    const w = await world({ text: ` ${TRADITIONAL}`, detected: 'zh' });
    const v = await review(w);
    assert.equal(v.text, SIMPLIFIED);
    assert.equal(v.rawText, ` ${TRADITIONAL}`, 'original output kept for the review session');
    assert.equal(v.scriptConversion, 'converted');
    assert.equal(v.detectedLanguage, 'zh');
    assert.equal(w.flow.confirm(), SIMPLIFIED);
    await done(w);
  });
  test('SC9 the user\'s edits are never converted, and confirming returns exactly what they typed', async () => {
    const w = await world({ text: TRADITIONAL, detected: 'zh' });
    await review(w);
    w.flow.setReviewText('我寫下了自己的話');
    assert.equal(view(w).text, '我寫下了自己的話');
    assert.equal(view(w).rawText, TRADITIONAL);
    assert.equal(w.flow.confirm(), '我寫下了自己的話');
    await done(w);
  });
  test('SC10 conversion failure: the original transcript is shown and the user can continue', async () => {
    const w = await world({ text: TRADITIONAL, detected: 'zh' }, { scriptConverter: () => () => { throw new Error('boom'); } });
    const v = await review(w);
    assert.equal(v.text, TRADITIONAL);
    assert.equal(v.scriptConversion, 'failed');
    assert.equal(w.flow.confirm(), TRADITIONAL);
    await done(w);
  });
  test('SC11 English and Japanese transcripts are presented exactly as Whisper wrote them', async () => {
    for (const [text, detected] of [['I was walking through a quiet garden.', 'en'], [JAPANESE, 'ja'], [JAPANESE, 'zh']]) {
      const w = await world({ text, detected });
      const v = await review(w);
      assert.equal(v.text, text);
      assert.equal(v.scriptConversion, 'skipped');
      await done(w);
    }
  });
  test('SC12 existing dream text and drafts are never converted: dictation is only appended', () => {
    const form = { text: '舊的夢：我在圖書館。', title: '我的標題', tags: ['裡'] };
    const next = addDictationToForm(form, SIMPLIFIED);
    assert.ok(next.text.startsWith('舊的夢：我在圖書館。'), 'earlier text untouched');
    assert.ok(next.text.endsWith(SIMPLIFIED));
    assert.equal(next.title, '我的標題');
    assert.deepEqual(next.tags, ['裡']);
    assert.equal(form.text, '舊的夢：我在圖書館。', 'input not mutated');
  });
});

describe('Production recognition settings', () => {
  test('WR1 always auto-detect, never translate, 2 threads — nothing can configure them', async () => {
    assert.deepEqual({ ...PRODUCTION_RECOGNITION }, { language: 'auto', threads: 2 });
    assert.equal(VOICE_THREADS, 2);
    assert.ok(Object.isFrozen(PRODUCTION_RECOGNITION));
    // A caller passing a language or thread count has no effect.
    const w = await world({ detected: 'zh', text: TRADITIONAL }, { recognitionLanguage: 'en', threads: 8, language: 'en' });
    await review(w);
    assert.ok(w.engine.log.some((l) => l.endsWith(' auto threads=2')), w.engine.log.join('\n'));
    assert.ok(!w.engine.log.some((l) => / (en|zh) threads=/.test(l)));
    await done(w);
    const engineSrc = fs.readFileSync(repo('src', 'voice', 'engine', 'whisperEngine.ts'), 'utf8');
    assert.match(engineSrc, /translate: false/);
    assert.doesNotMatch(engineSrc, /translate: true/);
  });
  test('WR2 the production voice path never reads the UI language or a stored speech language', () => {
    const files = [
      ['src', 'voice', 'flow', 'voiceFlow.ts'], ['src', 'voice', 'flow', 'modelSetup.ts'], ['src', 'voice', 'flow', 'sheetBinding.ts'],
      ['src', 'voice', 'engine', 'whisperEngine.ts'], ['src', 'voice', 'engine', 'serialEngine.ts'], ['src', 'voice', 'runtime.ts'],
      ['src', 'voice', 'scriptConversion.ts'],
    ];
    for (const f of files) {
      const src = fs.readFileSync(repo(...f), 'utf8');
      assert.doesNotMatch(src, /localeStore|useI18n|useAppLocale|i18n\/locale|preferences'|loadVoiceLanguage|recognitionLanguage/, path.join(...f));
    }
    const sheet = fs.readFileSync(repo('src', 'voice', 'ui', 'VoiceSheet.tsx'), 'utf8');
    assert.doesNotMatch(sheet, /recognitionLanguage|setLanguage|loadVoiceLanguage/, 'the voice sheet only reads the UI language for its own text');
  });
});
