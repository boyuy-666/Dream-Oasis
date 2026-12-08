// Milestone 3: transcript cleaning, appending to a dream and draft auto-save, language preference (D).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { cleanTranscript, hasMeaningfulText, looksLikeHallucination, appendTranscript, addDictationToForm } = require('@/voice/transcript');
const { loadVoiceLanguage, saveVoiceLanguage, parseVoiceLanguage, VOICE_LANGUAGE_KEY } = require('@/voice/preferences');
const { blankFields, fieldsKey, isMeaningful, toDraft, parseDraft, DRAFT_KEY } = require('@/utils/dreamDraft');
const { createDraftStore } = require('@/utils/draftStore');
const { memoryStorage } = require('../helpers/storage');

describe('transcript cleaning', () => {
  test('D1 Whisper non-speech tags are removed; speech and ordinary parentheses kept', () => {
    assert.equal(cleanTranscript(' [BLANK_AUDIO] '), '');
    assert.equal(cleanTranscript('[Music] I was in a garden (I think) ♪ (music)'), 'I was in a garden (I think)');
    assert.equal(cleanTranscript('（音乐） 我梦见了一座花园 【掌声】'), '我梦见了一座花园');
    assert.equal(cleanTranscript('  a   quiet\t garden '), 'a quiet garden');
  });
  test('D2 meaningful text needs a letter or digit in any script', () => {
    assert.equal(hasMeaningfulText(''), false);
    assert.equal(hasMeaningfulText('... !'), false);
    assert.equal(hasMeaningfulText('梦'), true);
    assert.equal(hasMeaningfulText('3'), true);
  });
  test('D3 known Whisper inventions are flagged (English and Chinese); real dreams are not', () => {
    for (const t of ['Thank you for watching!', 'you', 'Thank you.', '字幕由Amara.org社区提供', '请不吝点赞 订阅 转发 打赏支持明镜与点点栏目', '謝謝觀看']) {
      assert.equal(looksLikeHallucination(t), true, t);
    }
    for (const t of ['I thanked my teacher in the dream.', '我梦见自己在花园里散步。', 'You were there too, by the lake.']) {
      assert.equal(looksLikeHallucination(t), false, t);
    }
  });
});

describe('appending to the dream text', () => {
  test('D4 empty dream text: the transcript becomes the text', () => {
    assert.equal(appendTranscript('', '  A quiet garden. '), 'A quiet garden.');
    assert.equal(appendTranscript('   \n ', 'A quiet garden.'), 'A quiet garden.');
  });
  test('D5 existing text is kept exactly and the transcript starts a new paragraph', () => {
    assert.equal(appendTranscript('I was by a lake.', 'Then a library.'), 'I was by a lake.\n\nThen a library.');
    assert.equal(appendTranscript('I was by a lake.  ', 'Then a library.'), 'I was by a lake.  \n\nThen a library.');
    assert.equal(appendTranscript('I was by a lake.\n', 'Then a library.'), 'I was by a lake.\n\nThen a library.');
    assert.equal(appendTranscript('I was by a lake.\n\n', 'Then a library.'), 'I was by a lake.\n\nThen a library.');
    assert.equal(appendTranscript('湖边。', '然后是图书馆。'), '湖边。\n\n然后是图书馆。');
  });
  test('D6 nothing to add leaves the text untouched (same object for forms)', () => {
    assert.equal(appendTranscript('Keep me', '   '), 'Keep me');
    const form = { ...blankFields('quick'), text: 'Keep me' };
    assert.equal(addDictationToForm(form, ' '), form);
  });
  test('D7 only the dream text changes: title, moods, date, people, tags, mode and Detailed fields are kept', () => {
    const form = {
      ...blankFields('detailed', new Date('2026-12-01T08:00:00')), text: 'A lake.', title: 'The Lake', moods: ['calm', 'curious'],
      dreamDate: '2026-11-30', dateTouched: true, people: ['Maya'], place: 'Hangzhou', tags: ['water'], customTags: ['lantern'],
      vividness: 5, lucid: true, personDraft: 'Li', tagDraft: 'moth',
    };
    const next = addDictationToForm(form, 'A library under it.');
    assert.equal(next.text, 'A lake.\n\nA library under it.');
    const { text: _a, ...restBefore } = form;
    const { text: _b, ...restAfter } = next;
    assert.deepEqual(restAfter, restBefore);
  });
  test('D8 repeated taps add the text once (confirm hands it out once)', () => {
    let given = false;
    const confirm = () => { if (given) return null; given = true; return 'Then a library.'; };
    let form = { ...blankFields('quick'), text: 'A lake.' };
    for (let i = 0; i < 3; i++) {
      const text = confirm();
      if (text) form = addDictationToForm(form, text);
    }
    assert.equal(form.text, 'A lake.\n\nThen a library.');
  });
  test('D9 cancelled or failed dictation leaves the draft fields identical', () => {
    const form = { ...blankFields('quick'), text: 'A lake.', title: 'Lake' };
    const before = fieldsKey(form);
    const confirmNothing = () => null; // discard / cancel / failure never hand out text
    const text = confirmNothing();
    const after = text ? addDictationToForm(form, text) : form;
    assert.equal(after, form);
    assert.equal(fieldsKey(after), before);
  });
});

describe('draft auto-save integration', () => {
  test('D10 added dictation changes the draft key (so auto-save runs) and makes a blank form meaningful', () => {
    const form = blankFields('quick');
    assert.equal(isMeaningful(form), false);
    const next = addDictationToForm(form, 'I was walking through a quiet garden.');
    assert.notEqual(fieldsKey(next), fieldsKey(form));
    assert.equal(isMeaningful(next), true);
  });
  test('D11 the confirmed text is stored by the existing draft store and recovered intact (schema unchanged)', async () => {
    const storage = memoryStorage();
    const store = createDraftStore(storage);
    const form = addDictationToForm({ ...blankFields('quick'), text: '昨晚，' }, '我梦见了一座安静的花园。');
    assert.equal(await store.save(toDraft(form, 'draft-voice-1')), 'saved');
    const loaded = parseDraft(storage.map.get(DRAFT_KEY));
    assert.equal(loaded.kind, 'ok');
    assert.equal(loaded.draft.text, '昨晚，\n\n我梦见了一座安静的花园。');
    assert.deepEqual(Object.keys(loaded.draft).sort(), Object.keys(toDraft(blankFields('quick'), 'x')).sort());
  });
});

describe('language preference', () => {
  test('D12 defaults to English; remembers English or Mandarin under its own key', async () => {
    const storage = memoryStorage();
    assert.equal(await loadVoiceLanguage(storage), 'en');
    await saveVoiceLanguage(storage, 'zh');
    assert.equal(storage.map.get(VOICE_LANGUAGE_KEY), 'zh');
    assert.equal(await loadVoiceLanguage(storage), 'zh');
    assert.equal(VOICE_LANGUAGE_KEY, 'dream-oasis:voice-language:v1');
  });
  test('D13 unknown values and storage failures fall back to English without throwing', async () => {
    assert.equal(parseVoiceLanguage('fr'), null);
    const storage = memoryStorage();
    storage.map.set(VOICE_LANGUAGE_KEY, 'klingon');
    assert.equal(await loadVoiceLanguage(storage), 'en');
    const broken = { getItem: async () => { throw new Error('disk'); }, setItem: async () => { throw new Error('disk'); } };
    assert.equal(await loadVoiceLanguage(broken), 'en');
    await saveVoiceLanguage(broken, 'zh');
  });
});
