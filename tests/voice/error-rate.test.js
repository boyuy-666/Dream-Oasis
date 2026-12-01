// Milestone 2: English WER and Mandarin CER, including normalisation rules (W, Z).
require('./register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const {
  alignTokens,
  characterErrorRate,
  errorRateFor,
  guessHanScript,
  normalizeEnglishWords,
  normalizeMandarinChars,
  scriptMismatchHint,
  wordErrorRate,
} = require('@/voice/eval/errorRate');

const JFK = 'And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.';

describe('alignment', () => {
  test('W1 Levenshtein counts substitutions, deletions and insertions separately', () => {
    assert.deepEqual(alignTokens([...'kitten'], [...'sitting']), { substitutions: 2, deletions: 0, insertions: 1, hits: 4 });
    assert.deepEqual(alignTokens(['a', 'b', 'c'], ['a', 'c']), { substitutions: 0, deletions: 1, insertions: 0, hits: 2 });
    assert.deepEqual(alignTokens([], ['x']), { substitutions: 0, deletions: 0, insertions: 1, hits: 0 });
  });
});

describe('English WER', () => {
  test('W2 identical text scores 0', () => assert.equal(wordErrorRate(JFK, JFK).rate, 0));
  test('W3 case, punctuation and spacing differences are ignored', () => {
    const r = wordErrorRate(JFK, ' and so, my fellow americans -- ask not what your country can do for you; ask what you can do for your country ');
    assert.equal(r.rate, 0);
    assert.equal(r.referenceTokens, 22);
  });
  test('W4 one substituted word out of 22 → 1/22', () => {
    const r = wordErrorRate(JFK, JFK.replace('fellow', 'yellow'));
    assert.equal(r.substitutions, 1);
    assert.equal(r.errors, 1);
    assert.ok(Math.abs(r.rate - 1 / 22) < 1e-12);
  });
  test('W5 deletions and insertions are counted', () => {
    const r = wordErrorRate('i dreamed of a quiet garden', 'i dreamed of a very quiet green garden at night');
    assert.equal(r.insertions, 4);
    assert.equal(r.deletions, 0);
    assert.equal(wordErrorRate('i dreamed of a quiet garden', 'dreamed garden').deletions, 4);
  });
  test('W6 an empty transcript is 100% error; a long hallucination can exceed 100%', () => {
    assert.equal(wordErrorRate('a quiet garden', '').rate, 1);
    assert.ok(wordErrorRate('garden', 'thank you for watching please subscribe').rate > 1);
  });
  test('W7 no reference (empty or punctuation only) → no score (null)', () => {
    assert.equal(wordErrorRate('', 'anything'), null);
    assert.equal(wordErrorRate('  ... !!', 'anything'), null);
  });
  test('W8 apostrophes: curly and straight match; inside words they are kept; quotes are dropped', () => {
    assert.deepEqual(normalizeEnglishWords('I don’t know, ‘really’ it\'s fine'), ['i', "don't", 'know', 'really', "it's", 'fine']);
    assert.equal(wordErrorRate("don't", 'dont').rate, 1);
  });
  test('W9 hyphens and dashes split words; full-width characters are normalised', () => {
    assert.deepEqual(normalizeEnglishWords('well-known—night garden'), ['well', 'known', 'night', 'garden']);
    assert.deepEqual(normalizeEnglishWords('ＮＩＧＨＴ　１２'), ['night', '12']);
  });
  test('W10 numbers are compared as written (documented limitation)', () => {
    assert.equal(wordErrorRate('eleven seconds', '11 seconds').substitutions, 1);
  });
});

describe('Mandarin CER', () => {
  test('Z1 punctuation (full- and half-width) and spaces are ignored', () => {
    const r = characterErrorRate('我梦见了一座安静的花园。', ' 我梦见了 一座安静的花园 ');
    assert.equal(r.rate, 0);
    assert.equal(r.referenceTokens, 11);
    assert.equal(r.metric, 'CER');
  });
  test('Z2 one wrong character out of 11 → 1/11', () => {
    const r = characterErrorRate('我梦见了一座安静的花园。', '我梦见了一座安静的花圆。');
    assert.equal(r.substitutions, 1);
    assert.ok(Math.abs(r.rate - 1 / 11) < 1e-12);
  });
  test('Z3 missing and extra characters are deletions and insertions', () => {
    const r = characterErrorRate('昨晚做了个梦', '昨晚做梦了啊');
    assert.equal(r.errors, alignTokens(normalizeMandarinChars('昨晚做了个梦'), normalizeMandarinChars('昨晚做梦了啊')).substitutions + r.deletions + r.insertions);
    assert.equal(characterErrorRate('你好', '你好呀').insertions, 1);
  });
  test('Z4 full-width digits/letters become ordinary ones; Latin letters are single characters', () => {
    assert.deepEqual(normalizeMandarinChars('ＡＢ，１２！ ok'), ['a', 'b', '1', '2', 'o', 'k']);
    assert.equal(characterErrorRate('我有12个梦', '我有１２个梦').rate, 0);
  });
  test('Z5 characters outside the BMP count as one character each', () => {
    assert.equal(normalizeMandarinChars('𠮷野家').length, 3);
  });
  test('Z6 Simplified vs Traditional is not converted: it counts as errors and is flagged', () => {
    const r = characterErrorRate('我梦见了这个花园', '我夢見了這個花園');
    assert.ok(r.substitutions >= 4);
    assert.equal(guessHanScript('我梦见了这个花园'), 'simplified');
    assert.equal(guessHanScript('我夢見了這個花園'), 'traditional');
    assert.equal(scriptMismatchHint('我梦见了这个花园', '我夢見了這個花園'), true);
    assert.equal(scriptMismatchHint('我梦见了', '我梦见了'), false);
    assert.equal(guessHanScript('hello'), 'unknown');
  });
  test('Z7 no reference → null; language picks WER or CER', () => {
    assert.equal(characterErrorRate('。，', '你好'), null);
    assert.equal(errorRateFor('en', 'a b', 'a b').metric, 'WER');
    assert.equal(errorRateFor('zh', '你好', '你好').metric, 'CER');
  });
});
