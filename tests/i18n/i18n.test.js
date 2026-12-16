// Milestone 3.2: app-wide localization. Message key completeness (KC), domain values (DV),
// content and Reflection preservation (PR), locale-aware dates (DT), CJK typography (CJ),
// Dream Card title layout (CL) and the English-default guarantee (ED).
require('../helpers/register');
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { repo } = require('../helpers/register');

const { MESSAGES, messagesFor } = require('@/i18n/messages');
const { APP_LOCALES, DEFAULT_APP_LOCALE } = require('@/i18n/locale');
const {
  ELEMENT_KEYS, SYMBOL_KEYS, MEANING_KEYS, UNNAMED_TITLE,
  rarityLabel, moodLabelFor, elementLabel, symbolLabel, generatedTitleLabel, reflectionLabel, firstSentence,
} = require('@/i18n/domain');
const { MOODS } = require('@/data/moods');
const { SUGGESTED_TAGS } = require('@/data/dreamForm');
const { generateCard } = require('@/utils/generateCard');
const { toDreamView, toDreamViews } = require('@/utils/dreamView');
const D = require('@/utils/dreamDates');
const T = require('@/utils/dates');
const { draftPreview } = require('@/utils/dreamDraft');
const { hasCJK, cjkTextStyle, defaultCjkRole, childrenText, CJK_FONT_FAMILY } = require('@/theme/cjk');
const { fonts, type } = require('@/theme/typography');
const { cardTextLayout, COMPACT_CARD_WIDTH } = require('@/components/card/cardLayout');

const ZH = 'zh-Hans';
const RARITIES = ['common', 'rare', 'epic', 'legendary'];
const moodIds = MOODS.map((m) => m.key);

/** Flattens a message tree into [path, value] pairs. */
function leaves(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') leaves(v, p, out);
    else out.push([p, v]);
  }
  return out;
}
/** An argument that works as a string, number and boolean, so every message function can be called. */
const ARG = new String('7');
const render = (v) => (typeof v === 'function' ? v(...Array(Math.max(v.length, 4)).fill(ARG)) : v);

describe('Message key completeness', () => {
  test('KC1 every locale has exactly the English keys, with the same kind of value', () => {
    const en = new Map(leaves(MESSAGES.en).map(([p, v]) => [p, typeof v]));
    for (const { id } of APP_LOCALES) {
      const other = new Map(leaves(MESSAGES[id]).map(([p, v]) => [p, typeof v]));
      assert.deepEqual([...other.keys()].sort(), [...en.keys()].sort(), `${id}: same keys as English`);
      for (const [p, kind] of en) assert.equal(other.get(p), kind, `${id}.${p} is a ${kind}`);
    }
    assert.ok(en.size > 200, `a real catalogue (${en.size} entries)`);
  });
  test('KC2 every message renders to a non-empty string with no leaked placeholders', () => {
    for (const { id } of APP_LOCALES) {
      for (const [p, v] of leaves(MESSAGES[id])) {
        const s = render(v);
        assert.equal(typeof s, 'string', `${id}.${p}`);
        assert.ok(s.trim().length > 0, `${id}.${p} is empty`);
        assert.ok(!/undefined|NaN|\[object|\{\{|\$\{/.test(s), `${id}.${p} leaks a placeholder: ${s}`);
      }
    }
  });
  test('KC3 Chinese messages are actually translated (only brand names and numbers stay Latin)', () => {
    const allowed = new Set(['home.brand', 'profile.version', 'card.no', 'detail.vividnessValue', 'detail.shareFooter']);
    const untranslated = leaves(MESSAGES[ZH]).filter(([p, v]) => !hasCJK(render(v)) && !allowed.has(p)).map(([p]) => p);
    assert.deepEqual(untranslated, []);
    const english = leaves(MESSAGES.en).filter(([p, v]) => hasCJK(render(v))).map(([p]) => p);
    assert.deepEqual(english, [], 'no Chinese in the English catalogue');
  });
  test('KC4 an unknown locale falls back to English, never to missing keys', () => {
    assert.equal(messagesFor('fr'), MESSAGES.en);
    assert.equal(messagesFor(undefined), MESSAGES.en);
    assert.equal(messagesFor(ZH), MESSAGES[ZH]);
  });
  test('KC5 interpolation and counts', () => {
    assert.equal(MESSAGES.en.record.words(1), '1 word');
    assert.equal(MESSAGES.en.record.words(2), '2 words');
    assert.equal(MESSAGES.en.collection.collected(1), 'card collected');
    assert.equal(MESSAGES.en.collection.collected(3), 'cards collected');
    assert.equal(MESSAGES[ZH].record.words(2), '2 个字词');
    assert.equal(MESSAGES[ZH].collection.collected(3), '张已收藏');
  });
});

describe('Domain values (presentation only)', () => {
  test('DV1 every rarity, mood, element, symbol and built-in tag has a label in every locale', () => {
    for (const { id } of APP_LOCALES) {
      for (const r of RARITIES) assert.notEqual(rarityLabel(r, id), r, `${id} rarity ${r}`);
      for (const m of moodIds) assert.ok(moodLabelFor(m, id).length > 0);
      for (const e of ELEMENT_KEYS) assert.ok(elementLabel(e, id).length > 0);
      for (const s of SYMBOL_KEYS) assert.ok(symbolLabel(s, id).length > 0);
    }
    assert.equal(moodIds.length, 18);
    for (const m of moodIds) assert.ok(hasCJK(moodLabelFor(m, ZH)), `mood ${m}`);
    for (const e of ELEMENT_KEYS) assert.ok(hasCJK(elementLabel(e, ZH)), `element ${e}`);
    for (const t of SUGGESTED_TAGS) assert.ok(hasCJK(symbolLabel(t, ZH)), `built-in tag ${t}`);
    for (const r of RARITIES) assert.ok(hasCJK(rarityLabel(r, ZH)));
    assert.deepEqual(RARITIES.map((r) => rarityLabel(r, 'en')), ['Common', 'Rare', 'Epic', 'Legendary']);
  });
  test('DV2 every generateCard symbol, element, title and Reflection template is covered', () => {
    const words = ['fly', 'flying', 'water', 'ocean', 'fire', 'forest', 'house', 'moon', 'star', 'stars', 'falling', 'door'];
    const seenMeanings = new Set();
    for (const w of words) {
      for (const mood of moodIds) {
        const card = generateCard(`I saw a ${w} in the night`, mood);
        const title = generatedTitleLabel(card.title, ZH);
        assert.ok(hasCJK(title) && !/[A-Za-z]/.test(title), `title "${card.title}" (${mood}) → ${title}`);
        const reflection = reflectionLabel(card.interpretation, ZH);
        assert.ok(hasCJK(reflection) && !/[A-Za-z]/.test(reflection), `reflection for ${w}/${mood}`);
        assert.ok(hasCJK(elementLabel(card.element, ZH)));
        for (const s of card.symbols) assert.ok(hasCJK(symbolLabel(s, ZH)), `symbol ${s}`);
        seenMeanings.add(/speaks of (.+)\. Its/.exec(card.interpretation)[1]);
      }
    }
    const fallback = generateCard('Walking somewhere quiet', 'peaceful');
    seenMeanings.add(/speaks of (.+)\. Its/.exec(fallback.interpretation)[1]);
    assert.ok(hasCJK(reflectionLabel(fallback.interpretation, ZH)));
    assert.deepEqual([...seenMeanings].sort(), [...MEANING_KEYS].sort(), 'every meaning generateCard produces is translated');
    assert.equal(generatedTitleLabel('The Water Reverie', ZH), '水之遐想');
    assert.equal(generatedTitleLabel('The Door Whisper', ZH), '门之低语');
    assert.equal(generatedTitleLabel(UNNAMED_TITLE, ZH), '无名之梦');
    assert.equal(generatedTitleLabel(generateCard('ok', 'sad').title, ZH), '无名之梦');
  });
  test('DV3 English shows every stored value exactly as stored', () => {
    const card = generateCard('The moon over the ocean', 'eerie');
    assert.equal(generatedTitleLabel(card.title, 'en'), card.title);
    assert.equal(reflectionLabel(card.interpretation, 'en'), card.interpretation);
    for (const s of SYMBOL_KEYS) assert.equal(symbolLabel(s, 'en'), s);
    for (const e of ELEMENT_KEYS) assert.equal(elementLabel(e, 'en'), e);
  });
  test('DV4 user-authored and unknown values pass through unchanged (no partial translation)', () => {
    for (const v of ['my own tag', 'water', 'Waterfall', 'The Garden', 'Water Reverie', 'The Water Reverie!', 'The Unicorn Reverie', '月光', '']) {
      assert.equal(symbolLabel(v, ZH), v);
      assert.equal(generatedTitleLabel(v, ZH), v);
      assert.equal(elementLabel(v, ZH), v);
    }
    // generateCard's "first words" titles are the user's own words: never translated.
    const own = generateCard('Walking through a long corridor at night', 'curious');
    assert.equal(own.title, 'Walking through a long');
    assert.equal(generatedTitleLabel(own.title, ZH), own.title);
    assert.equal(rarityLabel('mythic', ZH), 'mythic');
    assert.equal(moodLabelFor('wistful', ZH), 'Wistful', 'unknown moods are never shown as another mood');
    assert.equal(moodLabelFor('', ZH), '未知');
  });
  test('DV5 firstSentence handles Latin and CJK punctuation', () => {
    assert.equal(firstSentence('This dream speaks of x. Its y tone.'), 'This dream speaks of x');
    assert.equal(firstSentence('这个梦诉说着转变与激情。它平静的基调表明……'), '这个梦诉说着转变与激情');
    assert.equal(firstSentence('No ending'), 'No ending');
  });
});

/** A stored dream as DreamsContext would hold it. */
function storedDream(over = {}) {
  const card = { ...generateCard('I was flying over a dark forest', 'peaceful'), rarity: 'epic' };
  return {
    id: 'd-1', text: 'I was flying over a dark forest', mood: 'peaceful', moods: ['peaceful', 'nostalgic'],
    createdAt: '2026-12-02T15:41:00.000Z', dreamDate: '2026-12-01', card,
    details: { people: ['Mia'], place: 'Lisbon', tags: ['Water', 'my lantern tag'], vividness: 4, lucid: true },
    ...over,
  };
}
const deepFreeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v); return Object.freeze(o); };

describe('Content preservation', () => {
  test('PR1 viewing in Chinese never mutates the stored dream', () => {
    const d = storedDream();
    const before = JSON.stringify(d);
    deepFreeze(d); // any write would throw
    const v = toDreamView(d, 1, ZH);
    assert.equal(JSON.stringify(d), before);
    assert.equal(v.rarity, 'epic', 'rarity key is passed through, never re-rolled');
    assert.equal(v.text, d.text, 'dream text is shown exactly as written');
    assert.deepEqual(v.details, d.details, 'people, place and tags as saved');
    assert.equal(v.title, '飞翔之遐想');
    assert.deepEqual(v.emotions, ['平静', '怀旧']);
    assert.equal(v.element, '风');
    assert.deepEqual(v.symbolKeys, d.card.symbols, 'raw symbol values kept for comparisons');
    assert.ok(hasCJK(v.reflection));
    assert.equal(v.dreamDate, '2026-12-01');
  });
  test('PR2 a custom title is never translated; English views are identical to the stored values', () => {
    const d = deepFreeze(storedDream({ title: 'The Water Reverie' }));
    assert.equal(toDreamView(d, 1, ZH).title, 'The Water Reverie', 'a user title that looks like a template stays');
    const en = toDreamView(d, 1);
    assert.equal(en.title, d.title);
    assert.equal(en.reflection, d.card.interpretation);
    assert.deepEqual(en.symbols, d.card.symbols);
  });
  test('PR3 an older or edited Reflection is shown exactly as stored', () => {
    const older = 'This dream speaks of something. It felt calm.';
    const edited = `${generateCard('the moon', 'sad').interpretation} I added a note.`;
    for (const text of [older, edited, '']) {
      const d = deepFreeze(storedDream({ card: { ...storedDream().card, interpretation: text } }));
      assert.equal(toDreamView(d, 1, ZH).reflection, text);
    }
    const unknownMood = generateCard('the moon', 'sad').interpretation.replace('Its sad tone', 'Its wistful tone');
    assert.equal(reflectionLabel(unknownMood, ZH), unknownMood);
  });
  test('PR4 card numbers and order do not depend on the locale', () => {
    const a = storedDream({ id: 'a', createdAt: '2026-11-01T10:00:00.000Z' });
    const b = storedDream({ id: 'b', createdAt: '2026-11-03T10:00:00.000Z' });
    const pick = (vs) => vs.map((v) => [v.id, v.no, v.rarity, v.motif]);
    assert.deepEqual(pick(toDreamViews([b, a], ZH)), pick(toDreamViews([b, a], 'en')));
  });
  test('PR5 draft preview: user text untouched, labels and dates localized', () => {
    const updatedAt = new Date(2026, 11, 2, 15, 41).toISOString();
    const draft = { mode: 'detailed', title: '', text: '  我梦见  一座花园 ', updatedAt };
    const zh = draftPreview(draft, 90, ZH);
    assert.equal(zh.heading, '我梦见 一座花园');
    assert.equal(zh.savedAt, '12月2日 · 15:41');
    assert.equal(zh.modeLabel, MESSAGES[ZH].record.detailed);
    const en = draftPreview({ ...draft, text: '' });
    assert.equal(en.heading, MESSAGES.en.dialogs.untitled);
    assert.equal(en.savedAt, '2 Dec · 3:41 PM');
    assert.equal(draftPreview({ ...draft, text: '' }, 90, ZH).heading, MESSAGES[ZH].dialogs.untitled);
  });
});

describe('Locale-aware dates', () => {
  test('DT1 the specification examples, in both locales', () => {
    const recorded = new Date(2026, 11, 2, 15, 41).toISOString(); // local time
    for (const [locale, dreamed, rec] of [
      ['en', 'Dreamed on December 1, 2026', 'Recorded December 2, 2026 · 3:41 PM ·'],
      [ZH, '梦见于 2026年12月1日', '记录于 2026年12月2日 · 15:41 ·'],
    ]) {
      const t = messagesFor(locale);
      assert.equal(t.detail.dreamedOn + D.formatKeyLong('2026-12-01', locale), dreamed);
      assert.equal(t.detail.recorded(T.fmtFullDate(recorded, locale), T.fmtTime(recorded, locale)), rec);
    }
  });
  test('DT2 date-key formatters in both locales (English output unchanged by default)', () => {
    const k = '2026-11-17';
    assert.equal(D.formatKeyMedium(k), 'Nov 17, 2026');
    assert.equal(D.formatKeyMedium(k, ZH), '2026年11月17日');
    assert.equal(D.formatKeyWeekday(k), 'Tuesday, November 17');
    assert.equal(D.formatKeyWeekday(k, ZH), '11月17日 星期二');
    assert.equal(D.formatKeyCardShort(k), '17 Nov');
    assert.equal(D.formatKeyCardShort(k, ZH), '11月17日');
    assert.equal(D.formatKeyCardLong(k, ZH), '2026年11月17日');
    assert.equal(D.formatMonth({ year: 2026, month: 12 }), 'December 2026');
    assert.equal(D.formatMonth({ year: 2026, month: 12 }, ZH), '2026年12月');
    assert.equal(D.weekdayLabels(ZH).join(''), '一二三四五六日');
    assert.equal(D.weekdayLabels().length, 7);
    assert.equal(D.weekdayNames(ZH)[0], '星期一');
    const now = new Date(2026, 10, 17, 9, 0);
    assert.equal(D.formatDreamDateChip('2026-11-17', now), 'Today · Nov 17');
    assert.equal(D.formatDreamDateChip('2026-11-16', now, ZH), '昨天 · 11月16日');
    assert.equal(D.formatDreamDateChip('2026-10-20', now, ZH), '2026年10月20日');
    assert.equal(D.formatKeyLong('not a date', ZH), '');
  });
  test('DT3 timestamps use local time in both locales', () => {
    const iso = new Date(2026, 11, 2, 9, 5).toISOString();
    assert.equal(T.fmtTime(iso), '9:05 AM');
    assert.equal(T.fmtTime(iso, ZH), '09:05');
    assert.equal(T.fmtTime(new Date(2026, 11, 2, 0, 7).toISOString()), '12:07 AM');
    assert.equal(T.fmtShort(iso, ZH), '12月2日');
    assert.equal(T.fmtLong(iso, ZH), '2026年12月2日');
    assert.equal(T.fmtFullDate(iso), 'December 2, 2026');
    const now = new Date(2026, 11, 4, 12, 0);
    assert.equal(T.fmtRelative(new Date(2026, 11, 4, 1, 0).toISOString(), now, ZH), '今天');
    assert.equal(T.fmtRelative(new Date(2026, 11, 3, 23, 0).toISOString(), now, ZH), '昨天');
    assert.equal(T.fmtRelative(iso, now, ZH), '周三 12月2日');
    assert.equal(T.fmtRelative(iso, now), 'Wed 2 Dec');
    assert.equal(T.fmtWeekday(new Date(2026, 11, 1), ZH), '12月1日 星期二');
    assert.equal(T.greetingKey(new Date(2026, 0, 1, 3)), 'greetingNight');
    assert.equal(T.greetingKey(new Date(2026, 0, 1, 20)), 'greetingEvening');
    for (const k of ['greetingNight', 'greetingMorning', 'greetingAfternoon', 'greetingEvening']) assert.ok(MESSAGES[ZH].home[k]);
  });
  test('DT4 a dream date never shifts a day in any time zone', () => {
    const script = `require(${JSON.stringify(repo('tests', 'helpers', 'register.js'))});
      const D = require('@/utils/dreamDates');
      process.stdout.write(JSON.stringify(['2026-12-01', '2026-01-01', '2024-02-29'].flatMap((k) => ['en', 'zh-Hans'].map((l) => [D.formatKeyLong(k, l), D.formatKeyWeekday(k, l), D.formatKeyCardShort(k, l)]))));`;
    const outputs = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Shanghai', 'UTC'].map((TZ) =>
      execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' }));
    for (const o of outputs) assert.equal(o, outputs[0]);
    const parsed = JSON.parse(outputs[0]);
    assert.deepEqual(parsed[0], ['December 1, 2026', 'Tuesday, December 1', '1 Dec']);
    assert.deepEqual(parsed[1], ['2026年12月1日', '12月1日 星期二', '12月1日']);
    assert.deepEqual(parsed[5], ['2024年2月29日', '2月29日 星期四', '2月29日']);
  });
});

describe('CJK typography', () => {
  test('CJ1 detection reads the text itself, not the UI locale', () => {
    for (const s of ['梦', '我梦见了 garden', 'Garden 花园', '夢を見た', 'ゆめ', '꿈', '“你好”', '，', 'ＡＢＣ']) assert.ok(hasCJK(s), s);
    for (const s of ['', 'Dream', 'Rêve à Paris', 'Nº 007', '— · …', '🌙', null, undefined]) assert.ok(!hasCJK(s), String(s));
    assert.equal(childrenText(['Nº ', 7, ' 梦']), 'Nº 7 梦');
    assert.equal(childrenText({ type: 'span' }), '');
  });
  test('CJ2 system Chinese font, no italic, letter spacing 0, no uppercase, moderate weight', () => {
    for (const [name, style] of Object.entries(type)) {
      const s = cjkTextStyle(style);
      assert.equal(s.fontFamily, CJK_FONT_FAMILY, name);
      assert.equal(s.fontStyle, 'normal', `${name}: never italic`);
      assert.equal(s.letterSpacing, 0, name);
      assert.equal(s.textTransform, 'none', name);
      assert.ok(['400', '500', '600'].includes(s.fontWeight), `${name}: weight ${s.fontWeight}`);
    }
    assert.equal(cjkTextStyle({ fontFamily: fonts.bodyBold, fontSize: 16 }).fontWeight, '600', 'bold is not excessive');
    assert.equal(cjkTextStyle(type.quote).fontStyle, 'normal');
  });
  // Changed in Milestone 3.2.1 (device screenshots: Chinese still oversized): semantic sizes
  // replace the uniform 0.94 scale — screen/detail title 26–28 (was 28–30), body 15–16 (was 16–17).
  test('CJ3 sizes and line heights: screen/detail title 26–28, body 15–16 at ≈1.6×', () => {
    const title = cjkTextStyle(type.title);
    assert.ok(title.fontSize >= 26 && title.fontSize <= 28, `detail title ${title.fontSize}`);
    assert.equal(defaultCjkRole(type.title), 'title');
    assert.ok(title.lineHeight / title.fontSize >= 1.25);
    const body = cjkTextStyle(type.body);
    assert.ok(body.fontSize >= 15 && body.fontSize <= 16);
    const ratio = body.lineHeight / body.fontSize;
    assert.ok(ratio >= 1.5 && ratio <= 1.7, `body line height ${ratio}`);
    const quote = cjkTextStyle(type.quote);
    assert.equal(defaultCjkRole(type.quote), 'paragraph');
    assert.ok(quote.lineHeight / quote.fontSize >= 1.5);
    assert.equal(defaultCjkRole(type.caption), 'ui');
    const asParagraph = cjkTextStyle(type.heading, 'paragraph');
    assert.ok(asParagraph.lineHeight / asParagraph.fontSize >= 1.55, 'explicit role wins');
  });
  test('CJ4 the original style is not mutated and other properties are kept', () => {
    const style = { fontFamily: fonts.body, fontSize: 14, color: '#fff', textAlign: 'center' };
    const copy = { ...style };
    const s = cjkTextStyle(style);
    assert.deepEqual(style, copy);
    assert.equal(s.color, '#fff');
    assert.equal(s.textAlign, 'center');
  });
});

describe('Dream Card title layout', () => {
  const DETAIL = [252, 268]; // detail / reveal card widths
  test('CL1 short English titles: one line, two-line Reflection', () => {
    for (const w of DETAIL) {
      const l = cardTextLayout('The Water Reverie', w);
      assert.equal(l.cjk, false);
      assert.equal(l.titleLines, 2);
      assert.equal(l.estimatedTitleLines, 1);
      assert.equal(l.reflectionLines, 2);
      assert.equal(l.renderedTitleSize, l.titleSize);
    }
  });
  test('CL2 long titles take two lines; the Reflection drops to one line and gaps tighten', () => {
    for (const title of ['The night I walked through the flooded library of my grandmother', '我在外婆被水淹没的图书馆里走了一整夜，直到天亮']) {
      for (const w of DETAIL) {
        const l = cardTextLayout(title, w);
        assert.equal(l.estimatedTitleLines, 2, title);
        assert.equal(l.titleLines, 2, 'never more than two lines on the card');
        assert.equal(l.reflectionLines, 1);
        assert.ok(l.bodyGap < cardTextLayout('Short', w).bodyGap);
      }
    }
  });
  // Changed in Milestone 3.2.1: dream titles on detail/reveal cards 20–22 pt (was 22–24).
  test('CL3 Chinese card titles render at 20–22 pt with a 1.3× line height', () => {
    for (const w of DETAIL) {
      const l = cardTextLayout('水之遐想', w);
      assert.equal(l.cjk, true);
      assert.ok(l.renderedTitleSize >= 20 && l.renderedTitleSize <= 22, `width ${w}: ${l.renderedTitleSize}`);
      assert.equal(l.titleLineHeight, Math.ceil(l.renderedTitleSize * 1.3));
      assert.equal(l.estimatedTitleLines, 1);
    }
    // Changed in the Milestone 3.2 final review (dominant-script rule): mostly-Chinese mixed titles
    // use the CJK typography; a mostly-English title with a Chinese word keeps the Latin one.
    assert.equal(cardTextLayout('我梦见了 garden 里的灯', 268).cjk, true, 'mostly Chinese → CJK metrics');
    assert.equal(cardTextLayout('Garden 花园 at night', 268).cjk, false, 'mostly English → Latin metrics, as rendered');
  });
  test('CL4 compact grid cards hide the Reflection and keep a readable minimum title size', () => {
    const l = cardTextLayout('A very long title that certainly wraps on a small card', 120);
    assert.equal(l.compact, true);
    assert.equal(l.reflectionLines, 0);
    assert.ok(l.titleSize >= 15);
    assert.equal(cardTextLayout('x', COMPACT_CARD_WIDTH).compact, false);
  });
  test('CL5 two title lines plus one Reflection line fit in the space of one title line plus two', () => {
    for (const w of DETAIL) {
      const one = cardTextLayout('Short', w);
      const two = cardTextLayout('我在外婆被水淹没的图书馆里走了一整夜，直到天亮', w);
      const reflectionLine = 0.055 * w * 1.4; // reflection type ≈ 5.5cq at 1.4×
      const used = (l, lines) => l.titleLineHeight * l.estimatedTitleLines + reflectionLine * lines + l.bodyGap * 3;
      assert.ok(used(two, two.reflectionLines) <= used(one, one.reflectionLines) + one.titleLineHeight * 0.75,
        'the body grows by less than a line, so the Element/Emotion row and date stay in the frame');
    }
  });
});

describe('English default', () => {
  test('ED1 the default is English and nothing reads the device language', () => {
    assert.equal(DEFAULT_APP_LOCALE, 'en');
    assert.deepEqual(APP_LOCALES.map((l) => l.id), ['en', ZH], 'no "System default" option');
    const dir = repo('src', 'i18n');
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
      const src = fs.readFileSync(path.join(dir, String(f)), 'utf8');
      assert.ok(!/expo-localization|getLocales|resolvedOptions|navigator\.language|deviceLanguage/.test(src), `${f} reads the device language`);
    }
  });
});

describe('Milestone 3.2 final review', () => {
  const { cjkScript, cjkDominantScript } = require('@/i18n/script');
  const { CJK_FONT_FAMILIES } = require('@/theme/cjk');
  const { cardBodyLayout } = require('@/components/card/cardLayout');

  test('CJ5 script detection: Chinese, Japanese, Korean, and the dominant-script rule', () => {
    assert.equal(cjkScript('我梦见了花园'), 'zh');
    assert.equal(cjkScript('夢の中で図書館にいた'), 'ja');
    assert.equal(cjkScript('꿈속의 정원'), 'ko');
    assert.equal(cjkScript('Garden'), null);
    assert.equal(cjkDominantScript('我梦见了 garden 里的灯'), 'zh', 'mostly Chinese with an English word');
    assert.equal(cjkDominantScript('记录于 2026年12月2日 · 15:41'), 'zh');
    assert.equal(cjkDominantScript('I dreamed about my grandmother’s house in 北京 last night.'), null, 'mostly English keeps Latin typography');
    assert.equal(cjkDominantScript('Nº 007'), null);
    assert.equal(cjkDominantScript(''), null);
  });
  test('CJ6 each CJK script gets its own iOS system font; PingFang SC is never forced on Japanese or Korean', () => {
    assert.equal(cjkTextStyle(type.title).fontFamily, 'PingFang SC');
    assert.equal(cjkTextStyle(type.title, 'title', 'ja').fontFamily, 'Hiragino Sans');
    assert.equal(cjkTextStyle(type.body, 'paragraph', 'ko').fontFamily, 'Apple SD Gothic Neo');
    assert.deepEqual(Object.keys(CJK_FONT_FAMILIES).sort(), ['ja', 'ko', 'zh']);
    for (const s of ['ja', 'ko']) {
      const style = cjkTextStyle(type.quote, undefined, s);
      assert.equal(style.fontStyle, 'normal');
      assert.equal(style.letterSpacing, 0);
    }
  });
  test('CJ7 Latin typography is untouched: AppText and TextField only switch for mainly-CJK text', () => {
    for (const f of ['src/components/ui/AppText.tsx', 'src/components/ui/TextField.tsx']) {
      const src = fs.readFileSync(repo(f), 'utf8');
      assert.match(src, /cjkDominantScript\(/, f);
      assert.doesNotMatch(src, /hasCJK\(/, `${f} must not switch fonts for a single CJK character`);
    }
    assert.equal(cardTextLayout('The Library Under the Lake', 268).renderedTitleSize, cardTextLayout('The Library Under the Lake', 268).titleSize);
  });
  test('CL6 the measured title line count overrides the estimate, so the Reflection never overflows', () => {
    for (const w of [252, 268]) {
      const shortTitle = cardTextLayout('Lake', w);
      assert.deepEqual(cardBodyLayout(shortTitle, w, 2), { reflectionLines: 1, bodyGap: 1.8 * (w / 100) }, 'renders on 2 lines despite the estimate');
      const longTitle = cardTextLayout('我在外婆被水淹没的图书馆里走了一整夜，直到天亮', w);
      assert.deepEqual(cardBodyLayout(longTitle, w, 1), { reflectionLines: 2, bodyGap: 2.4 * (w / 100) });
      assert.deepEqual(cardBodyLayout(longTitle, w, null), { reflectionLines: longTitle.reflectionLines, bodyGap: longTitle.bodyGap }, 'estimate until measured');
    }
    const compact = cardTextLayout('A long title on a small card', 120);
    assert.deepEqual(cardBodyLayout(compact, 120, 2), { reflectionLines: 0, bodyGap: compact.bodyGap });
    const card = fs.readFileSync(repo('src', 'components', 'card', 'DreamCard.tsx'), 'utf8');
    assert.match(card, /numberOfLines=\{2\} onTextLayout=\{onTitleLayout\}/, 'card title: at most 2 lines, measured');
    assert.match(card, /reflection: \{[^}]*flexShrink: 1/, 'only the Reflection may shrink');
  });
  test('CL7 long English, Chinese and mixed titles: complete in the data and in the detail view', () => {
    const titles = [
      'The night I walked through the flooded library of my grandmother and found my own name',
      '我在外婆被水淹没的图书馆里走了一整夜，直到天亮才找到写着我名字的那本书',
      '我梦见 Starbucks 变成了一座漂浮在湖上的玻璃温室，里面开满了夜来香',
    ];
    for (const title of titles) {
      const v = toDreamView(storedDream({ title }), 1, ZH);
      assert.equal(v.title, title, 'never shortened in the view model');
      assert.equal(cardTextLayout(title, 268).estimatedTitleLines, 2);
    }
    const detail = fs.readFileSync(repo('src', 'app', 'card', '[id].tsx'), 'utf8');
    assert.match(detail, /<AppText variant="title">\{dream\.title\}<\/AppText>/, 'detail title has no line limit');
  });
  test('LZ1 the sample dream is offered in the current UI language; stored samples are untouched', () => {
    assert.notEqual(MESSAGES.en.record.sampleText, MESSAGES[ZH].record.sampleText);
    assert.ok(hasCJK(MESSAGES[ZH].record.sampleText) && hasCJK(MESSAGES[ZH].record.sampleTitle));
    assert.ok(!hasCJK(MESSAGES.en.record.sampleText));
    const record = fs.readFileSync(repo('src', 'app', '(tabs)', 'record.tsx'), 'utf8');
    assert.match(record, /text: t\.record\.sampleText, title: f\.title \|\| t\.record\.sampleTitle/, 'fills the form only; a typed title is kept');
    // A Chinese sample still creates a valid card through the unchanged generateCard.
    const card = generateCard(MESSAGES[ZH].record.sampleText, 'curious');
    assert.ok(RARITIES.includes(card.rarity));
  });
  test('LZ2 visible error messages follow a language change (stored as message references, not text)', () => {
    for (const f of ['src/app/(tabs)/record.tsx', 'src/app/edit/[id].tsx', 'src/app/card/[id].tsx']) {
      const src = fs.readFileSync(repo(f), 'utf8');
      assert.doesNotMatch(src, /useState<string \| null>/, `${f}: no translated text held in state`);
      assert.doesNotMatch(src, /set\w*Error\(t\./, `${f}: errors are set as (m) => m.… references`);
    }
  });
  test('LZ3 internal identifiers stay unchanged in every locale', () => {
    const d = deepFreeze(storedDream());
    for (const { id } of APP_LOCALES) {
      const v = toDreamView(d, 1, id);
      assert.equal(v.rarity, 'epic');
      assert.deepEqual(v.symbolKeys, d.card.symbols);
      assert.equal(v.id, d.id);
    }
    assert.equal(d.mood, 'peaceful');
    assert.deepEqual(d.moods, ['peaceful', 'nostalgic']);
    assert.equal(d.card.element, generateCard('I was flying over a dark forest', 'peaceful').element);
  });
});

describe('Milestone 3.2.1 CJK visual polish', () => {
  const { cjkFontSize } = require('@/theme/cjk');
  const { estimateTextWidth } = require('@/components/card/cardLayout');
  const size = (style) => cjkTextStyle(style).fontSize;
  const within = (v, lo, hi, what) => assert.ok(v >= lo && v <= hi, `${what}: ${v} not in ${lo}–${hi}`);

  test('CV1 semantic sizes follow the revised specification', () => {
    within(size(type.hero), 30, 34, 'hero greeting'); // ≈ 20% below the previous 37.5
    within(size(type.title), 26, 28, 'main screen title');
    within(size(type.heading), 20, 24, 'section heading');
    within(cjkFontSize(26, fonts.display), 22, 24, 'feature-card heading (Garden CTA style)');
    for (const latin of [20, 21]) within(cjkFontSize(latin, fonts.display), 20, 22, `dream title ${latin}`);
    within(size(type.body), 15, 16, 'body');
    within(size(type.button), 15, 16, 'button');
    within(size(type.small), 13, 14, 'secondary');
    within(size(type.caption), 13, 14, 'caption');
    within(size(type.label), 11, 12, 'label');
    within(size(type.quote), 16, 18, 'Reflection quote');
    assert.ok(size(type.hero) <= 37.5 * 0.82, 'hero reduced by ≈ 20% or more from Milestone 3.2');
  });
  test('CV2 sizes keep their order (no inversions) and large text is reduced the most', () => {
    for (const family of [fonts.display, fonts.displayItalic, fonts.body]) {
      let prev = 0;
      for (let s = 8; s <= 60; s += 0.5) {
        const c = cjkFontSize(s, family);
        assert.ok(c >= prev, `${family} ${s}`);
        assert.ok(c <= s, `${family} ${s} never enlarged`);
        prev = c;
      }
    }
    assert.ok(cjkFontSize(40, fonts.display) / 40 < cjkFontSize(22, fonts.display) / 22);
    assert.equal(cjkFontSize(11, fonts.body), 11, 'small UI text is not shrunk');
    assert.equal(cjkFontSize(14, fonts.body), 14);
  });
  test('CV3 the Garden greeting: both lines at the hero size with a tighter title line height', () => {
    const first = cjkTextStyle(type.hero);
    const accent = cjkTextStyle({ ...type.hero, fontFamily: fonts.displayItalic });
    assert.equal(accent.fontSize, first.fontSize, 'the pink accent line matches the first line');
    assert.equal(accent.lineHeight, first.lineHeight, 'not the paragraph line height (was 1.6×)');
    assert.equal(accent.fontStyle, 'normal');
    assert.ok(first.lineHeight * 2 <= 98 * 0.8, `two greeting lines ${first.lineHeight * 2} vs 98 before`);
    // Changed in the Milestone 3.2.1 final refinement: large Chinese headings are Regular (was Medium).
    assert.equal(first.fontWeight, '400', 'regular weight for large Chinese headings');
  });
  // Changed in the Milestone 3.2.1 device corrections: on the iPhone the 21 pt heading still wrapped
  // in the 220 pt column; Chinese now uses 19.5 pt in a column widened up to the artwork (DC4).
  // Changed again in the final typography adjustments (owner-approved): Chinese CTA heading 18 pt (was 19.5).
  test('CV4 Garden CTA heading (Chinese 18 pt, balanced if it wraps); Collection title is one line', () => {
    const garden = fs.readFileSync(repo('src', 'app', '(tabs)', 'index.tsx'), 'utf8');
    const ctaSize = Number(/styles\.ctaTitle\} cjkSize=\{(\d+(?:\.\d+)?)\}/.exec(garden)[1]);
    assert.equal(ctaSize, 18, 'Chinese CTA heading');
    assert.match(garden, /<BalancedText style=\{styles\.ctaTitle\}/, 'wraps only at its natural break');
    assert.ok(!MESSAGES[ZH].collection.title.includes('\n'), 'no forced line break');
    const collection = fs.readFileSync(repo('src', 'app', '(tabs)', 'collection.tsx'), 'utf8');
    const titleSize = Number(/t\.collection\.title/.test(collection) && /variant="title" cjkSize=\{(\d+)\}/.exec(collection)[1]);
    assert.ok(titleSize <= 28 * 0.8, `Collection title ≈ 20–25% smaller than 28 (${titleSize})`);
    assert.ok(estimateTextWidth(MESSAGES[ZH].collection.title, titleSize) < 342 - 120, 'one line beside the count');
    assert.match(collection, /fontSize: 48/, 'the count keeps its size');
  });
  test('CV5 grid thumbnails 17–18 pt, growing with the card width', () => {
    let prev = 0;
    for (let w = 150; w < COMPACT_CARD_WIDTH; w += 4) {
      const l = cardTextLayout('我在外婆的图书馆里', w);
      within(l.renderedTitleSize, 17, 18, `grid card ${w}`);
      assert.ok(l.renderedTitleSize >= prev);
      prev = l.renderedTitleSize;
    }
    assert.equal(cardTextLayout('The Water Reverie', 164).renderedTitleSize, cardTextLayout('The Water Reverie', 164).titleSize, 'English unchanged');
  });
  test('CV6 English typography tokens are unchanged', () => {
    assert.deepEqual(type, {
      hero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, letterSpacing: -0.4 },
      title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 33 },
      heading: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26 },
      quote: { fontFamily: fonts.displayItalic, fontSize: 19, lineHeight: 26 },
      body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
      bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 22 },
      small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
      caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
      button: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 20, letterSpacing: 0.16 },
      label: { fontFamily: fonts.bodySemibold, fontSize: 11, lineHeight: 14, letterSpacing: 1.5, textTransform: 'uppercase' },
    });
    const appText = fs.readFileSync(repo('src', 'components', 'ui', 'AppText.tsx'), 'utf8');
    assert.match(appText, /script \? cjkTextStyle\(.*, cjkSize, .*\) : base/, 'cjkSize only applies to CJK text');
  });
  test('CV7 Chinese weights: Regular headings and text, Medium section headings and buttons, Semibold only for emphasis', () => {
    const { CJK_VARIANT_WEIGHT } = require('@/theme/cjk');
    const zh = (style, weight) => cjkTextStyle(style, undefined, 'zh', undefined, weight).fontWeight;
    // Large headings: Garden greeting (both lines), page titles, dream card titles.
    assert.equal(zh(type.hero), '400');
    assert.equal(zh({ ...type.hero, fontFamily: fonts.displayItalic }), '400');
    assert.equal(zh(type.title), '400');
    assert.equal(zh({ fontFamily: fonts.display, fontSize: 25.7 }), '400', 'detail card title');
    assert.equal(zh({ fontFamily: fonts.display, fontSize: 17.4 }), '400', 'grid card title');
    assert.equal(zh({ fontFamily: fonts.display, fontSize: 20 }), '400', 'dream title in lists');
    // Body text and the Reflection.
    assert.equal(zh(type.body), '400');
    assert.equal(zh(type.quote), '400');
    assert.equal(zh({ fontFamily: fonts.displayItalic, fontSize: 5.3 * 2.68 }), '400', 'card Reflection');
    // Section headings and buttons: Medium (AppText applies the variant weight).
    assert.equal(CJK_VARIANT_WEIGHT.heading, '500');
    assert.equal(CJK_VARIANT_WEIGHT.button, '500');
    assert.equal(zh(type.heading, CJK_VARIANT_WEIGHT.heading), '500');
    assert.equal(zh(type.button, CJK_VARIANT_WEIGHT.button), '500');
    const garden = fs.readFileSync(repo('src', 'app', '(tabs)', 'index.tsx'), 'utf8');
    assert.match(garden, /styles\.ctaTitle\} cjkSize=\{18\} cjkWeight="500"/, 'Garden feature heading: Medium (18 pt since the final adjustments)');
    // Semibold remains for deliberate emphasis; nothing heavier.
    assert.equal(zh(type.bodyStrong), '600');
    assert.equal(zh({ fontFamily: fonts.bodyBold, fontSize: 16 }), '600');
    for (const style of Object.values(type)) assert.ok(['400', '500', '600'].includes(zh(style)));
  });
  test('CV8 Japanese and Korean weights are unchanged, and a Chinese weight override never reaches them', () => {
    for (const script of ['ja', 'ko']) {
      const w = (style, weight) => cjkTextStyle(style, undefined, script, undefined, weight).fontWeight;
      assert.equal(w(type.title), '500');
      assert.equal(w(type.hero), '500');
      assert.equal(w(type.button, '500'), '600');
      assert.equal(w(type.heading, '500'), '500');
      assert.equal(w(type.body), '400');
      assert.equal(w(type.quote), '400');
    }
    const appText = fs.readFileSync(repo('src', 'components', 'ui', 'AppText.tsx'), 'utf8');
    assert.match(appText, /script \? cjkTextStyle\(.*cjkWeight \?\? CJK_VARIANT_WEIGHT\[variant\]\) : base/, 'weights only change CJK text');
  });
});

describe('Milestone 3.2.1 device corrections', () => {
  const { inputTypographyText, cjkDominantScript: dominant, CJK_DREAM_INPUT_SIZE } = require('@/theme/cjk');
  const { BREAK_HINT, applyBreakHints, hasBreakHints, stripBreakHints } = require('@/i18n/lineBreak');
  const { estimateTextWidth } = require('@/components/card/cardLayout');
  const read = (...p) => fs.readFileSync(repo(...p), 'utf8');
  const zhPlaceholder = MESSAGES[ZH].record.heroPlaceholder;
  const enPlaceholder = MESSAGES.en.record.heroPlaceholder;

  test('DC1 an empty input takes its typography from the placeholder; a non-empty one from its content', () => {
    assert.equal(inputTypographyText('', zhPlaceholder), zhPlaceholder, 'empty string is not nullish: still the placeholder');
    assert.equal(inputTypographyText(undefined, zhPlaceholder), zhPlaceholder);
    assert.equal(inputTypographyText(null, zhPlaceholder), zhPlaceholder);
    assert.equal(inputTypographyText('  \n ', zhPlaceholder), zhPlaceholder, 'whitespace has no script');
    assert.equal(inputTypographyText('我梦见了花园', enPlaceholder), '我梦见了花园');
    assert.equal(inputTypographyText('I dreamed', zhPlaceholder), 'I dreamed');
    assert.equal(inputTypographyText('', undefined), '');
    const value = '  我梦见了  ';
    inputTypographyText(value, zhPlaceholder);
    assert.equal(value, '  我梦见了  ', 'content is only read, never trimmed or changed');
  });
  test('DC2 Chinese placeholder, English placeholder, Chinese, English and mixed input', () => {
    const style = (value, placeholder) => dominant(inputTypographyText(value, placeholder));
    assert.equal(style('', zhPlaceholder), 'zh', 'Chinese placeholder → Chinese typography');
    assert.equal(style('', enPlaceholder), null, 'English placeholder → unchanged Latin typography');
    assert.equal(style('我昨晚梦见了一座湖底的图书馆', enPlaceholder), 'zh', 'Chinese input in the English UI');
    assert.equal(style('I was swimming in a quiet lake', zhPlaceholder), null, 'English input stays Latin in the Chinese UI');
    assert.equal(style('我梦见了 Starbucks 里的灯', zhPlaceholder), 'zh', 'mixed, mostly Chinese');
    assert.equal(style('I met 小林 at the station last night', zhPlaceholder), null, 'mixed, mostly English');
    // Dream-writing inputs: one consistent 17 pt for placeholder and text; single-line fields 15 pt.
    assert.equal(CJK_DREAM_INPUT_SIZE, 17);
    const hero = cjkTextStyle({ fontFamily: fonts.display, fontSize: 21, lineHeight: 30 }, 'paragraph', 'zh', CJK_DREAM_INPUT_SIZE);
    assert.equal(hero.fontSize, 17);
    assert.equal(hero.fontFamily, 'PingFang SC');
    assert.equal(cjkTextStyle({ fontFamily: fonts.body, fontSize: 16 }, 'ui').fontSize, 15, 'title input ≈ 15 pt');
    const field = read('src', 'components', 'ui', 'TextField.tsx');
    assert.match(field, /inputStyle\(inputTypographyText\(input\.value, input\.placeholder\), multiline, hero\)/);
    assert.doesNotMatch(field, /input\.value \?\? input\.placeholder/, 'the nullish-coalescing bug is gone');
    assert.match(field, /multiline \? CJK_DREAM_INPUT_SIZE : undefined/);
  });
  test('DC3 preferred break hints sit at natural points and never change the text', () => {
    const zh = MESSAGES[ZH].home;
    assert.equal(applyBreakHints(zh.ctaTitle), '昨夜给你\n留下了什么？', 'never an isolated 么？');
    assert.equal(applyBreakHints(zh.lede), '在你沉睡时，花园悄悄生长。\n趁记忆还清晰，把梦写下来吧。');
    assert.equal(applyBreakHints(zh.ctaBody), '大多数梦会在醒来几分钟内淡去。\n写下几句就够了。');
    for (const k of ['ctaTitle', 'lede', 'ctaBody']) {
      assert.equal(zh[k].split(BREAK_HINT).length, 2, `${k}: one hint`);
      assert.ok(!stripBreakHints(zh[k]).includes(BREAK_HINT));
    }
    assert.equal(stripBreakHints(zh.ctaTitle), '昨夜给你留下了什么？');
    for (const [p, v] of leaves(MESSAGES.en)) assert.ok(!hasBreakHints(String(render(v))), `en.${p} has no hints`);
    // BalancedText is only ever given catalogue text, never user content.
    const garden = read('src', 'app', '(tabs)', 'index.tsx');
    for (const m of garden.matchAll(/<BalancedText[^>]*>\{([^}]+)\}<\/BalancedText>/g)) assert.match(m[1], /^t\.home\.(ctaTitle|lede|ctaBody)$/);
    assert.match(read('src', 'components', 'ui', 'BalancedText.tsx'), /e\.nativeEvent\.lines\.length > 1/, 'breaks only when the device wraps');
  });
  test('DC4 Garden CTA: the Chinese column widens up to the artwork, which stays clear (estimate, not a device guarantee)', () => {
    const garden = read('src', 'app', '(tabs)', 'index.tsx');
    const padX = Number(/const CTA_PAD_X = (\d+)/.exec(garden)[1]);
    const clear = Number(/const CTA_ART_CLEAR = (\d+)/.exec(garden)[1]);
    assert.match(garden, /locale === 'zh-Hans' \? Math\.max\(220, width - spacing\.lg \* 2 - CTA_PAD_X - CTA_ART_CLEAR\) : 220/, 'English keeps 220 pt');
    const heading = stripBreakHints(MESSAGES[ZH].home.ctaTitle);
    for (const screen of [375, 390, 393, 402, 430, 440]) {
      const card = screen - 48;
      const column = Math.max(220, card - padX - clear);
      const bloomLeft = card - 140 + 89; // art box at right −10 (150 wide); the bloom starts at x = 89 of 150
      assert.ok(padX + column <= bloomLeft - 8, `${screen}: column ends ≥ 8 pt before the bloom`);
      assert.ok(column >= 220, `${screen}: never narrower than the English column`);
      assert.ok(estimateTextWidth(heading, 18) <= column - 20, `${screen}: one line at the standard text size (estimated)`);
    }
  });
  test('DC5 Record: Chinese sizes, Medium mode labels, and the last row clears the save-bar fade (Record and Edit)', () => {
    const record = read('src', 'app', '(tabs)', 'record.tsx');
    assert.match(record, /<AppText variant="title" cjkSize=\{24\}>\{t\.record\.heading\}/);
    // Final typography adjustments (owner-approved): Speak and sample 13 pt (were 12.5).
    assert.match(record, /cjkSize=\{13\} cjkWeight="500">\{vt\.speak\}/);
    assert.match(record, /cjkSize=\{13\}>\{t\.record\.useSample\}/);
    assert.match(read('src', 'components', 'ui', 'Segmented.tsx'), /style=\{styles\.label\} cjkWeight="500"/);
    assert.equal(cjkTextStyle(type.small, 'ui', 'zh', undefined, '500').fontSize, 14, 'mode labels 14 pt');
    for (const f of [['src', 'app', '(tabs)', 'record.tsx'], ['src', 'app', 'edit', '[id].tsx']]) {
      const src = read(...f);
      const fade = Number(/const SAVE_FADE = (\d+)/.exec(src)[1]);
      assert.match(src, /paddingBottom: SAVE_FADE \+ spacing\.lg/, `${f.at(-1)}: bottom padding clears the fade`);
      assert.match(src, /saveFade: \{[^}]*top: -SAVE_FADE, height: SAVE_FADE/);
      assert.ok(require('@/theme/spacing').spacing.lg >= 16 && fade === 28, 'the last row ends ≥ 16 pt above the 28 pt fade');
      assert.match(src, /<LinearGradient colors=\{gradients\.saveBar\} style=\{styles\.saveFade\} pointerEvents="none"/, 'the fade never takes touches');
    }
  });
  test('DC6 Date picker: Chinese sizes, 46 pt rows (Chinese only), and the panel scrolls when it cannot fit', () => {
    const picker = read('src', 'components', 'ui', 'DreamDatePicker.tsx');
    const grid = read('src', 'components', 'ui', 'CalendarGrid.tsx');
    assert.match(picker, /variant="title" accessibilityRole="header" cjkSize=\{22\}/);
    assert.match(picker, /accessibilityLiveRegion="polite" cjkSize=\{13\}/);
    assert.match(picker, /titleCjkSize=\{18\}/);
    assert.match(picker, /dense=\{zh\}/, 'English picker keeps its rows');
    assert.match(grid, /cjkSize=\{dense \? 12 : undefined\}/, 'weekday labels 12 pt');
    const row = Number(/export const DENSE_ROW = (\d+)/.exec(grid)[1]);
    assert.ok(row >= 44 && row <= 46, `row ${row} pt keeps ≥ 44 pt touch targets`);
    assert.match(grid, /countSlotDense: \{ height: DENSE_ROW - 36 \}/, 'day circle (36) + slot = row');
    assert.match(grid, /cell: \{ flex: 1, alignItems: 'center', minHeight: 50 \}/, 'Dream Calendar rows unchanged');
    assert.match(picker, /<ScrollView bounces=\{false\}/);
    assert.match(picker, /maxHeight: '100%'/);
    // Updated in the Phase 3.1.4 date-integrity follow-up: a future selection used to be replaced
    // by today at confirmation; it is now refused (Confirm disabled, re-checked when pressed) and
    // never substituted. Future dates are still never confirmed (pure rule: UD12).
    assert.match(picker, /disabled=\{!confirmableDate\(draft, now\)\}/, 'future or invalid dates cannot be confirmed');
    assert.match(picker, /const chosen = confirmableDate\(draft, new Date\(\)\);\s*if \(chosen\) onConfirm\(chosen\);/, 're-checked at confirmation');
    assert.doesNotMatch(picker, /todayKey\(\) : draft/, 'no date is substituted at confirmation');
  });
});

describe('Mood chip label size', () => {
  const read = (...p) => fs.readFileSync(repo(...p), 'utf8');
  // Updated in the final typography adjustments: Collection filters now have their own approved 13 pt (FT1).
  test('MC1 Chinese emotion chips and More / Show fewer match the 12.5 pt Symbols/Tags chips', () => {
    const mood = read('src', 'components', 'ui', 'MoodSelector.tsx');
    const chip = read('src', 'components', 'ui', 'Chip.tsx');
    assert.match(mood, /export const MOOD_CJK_SIZE = 12\.5;/);
    assert.match(mood, /<Chip key=\{m\.key\}.*cjkSize=\{MOOD_CJK_SIZE\} \/>/, 'emotion chips: 13.5 → 12.5 pt');
    assert.match(mood, /<AppText variant="small" color=\{colors\.textSecondary\} cjkSize=\{MOOD_CJK_SIZE\}>\s*\{expanded \? t\.moods\.fewer/, 'More / Show fewer: 14 → 12.5 pt');
    // The override applies to CJK labels only, after the defaults that other chips keep.
    assert.match(chip, /cjkSize=\{cjk \? cjkSize \?\? \(size === 'tag' \? 12\.5 : 13\.5\) : undefined\}/, 'tags 12.5, filters 13.5; Latin labels untouched');
    assert.match(chip, /chip: \{[^}]*minHeight: 38, paddingHorizontal: 14/, 'chip height and padding unchanged');
    assert.match(chip, /chipCjk: \{ paddingHorizontal: 12, gap: 5 \}/);
    assert.match(mood, /more: \{[^}]*minHeight: 38, paddingHorizontal: 14/, 'More button height and padding unchanged');
    // Same component in Quick Record, Detailed Record and Edit; Collection filters and tag chips have no override.
    assert.match(read('src', 'app', '(tabs)', 'record.tsx'), /<MoodSelector/);
    assert.match(read('src', 'app', 'edit', '[id].tsx'), /<MoodSelector/);
    const collection = read('src', 'app', '(tabs)', 'collection.tsx');
    const chipLines = (src) => src.split('\n').filter((l) => l.includes('<Chip '));
    assert.equal(chipLines(collection).length, 1, 'the rarity filter chips');
    for (const l of chipLines(collection)) assert.ok(!l.includes('MOOD_CJK_SIZE'), 'Collection filters are not emotion chips');
    const recordChips = chipLines(read('src', 'app', '(tabs)', 'record.tsx'));
    assert.ok(recordChips.some((l) => l.includes('size="tag"')));
    for (const l of recordChips) assert.ok(!l.includes('cjkSize'), 'Symbols/Tags keep their own 12.5 pt');
    assert.equal(cjkTextStyle(type.small, undefined, 'zh', 12.5).fontSize, 12.5);
    assert.equal(cjkTextStyle(type.small, undefined, 'zh', 12.5).fontWeight, '400', 'weight unchanged (Regular; Semibold only when selected)');
  });
});

describe('Final Chinese typography sizes', () => {
  const read = (...p) => fs.readFileSync(repo(...p), 'utf8');
  const sizeOf = (src, re, what) => {
    const m = re.exec(src);
    assert.ok(m, `${what}: override not found`);
    return Number(m[1]);
  };
  test('FT1 the eight approved Chinese sizes are applied exactly where requested', () => {
    const garden = read('src', 'app', '(tabs)', 'index.tsx');
    const record = read('src', 'app', '(tabs)', 'record.tsx');
    const collection = read('src', 'app', '(tabs)', 'collection.tsx');
    // Garden
    assert.equal(sizeOf(garden, /styles\.latestTitle\} numberOfLines=\{1\} cjkSize=\{([\d.]+)\}>\{latest\.title\}/, 'latest title'), 18);
    assert.equal(sizeOf(garden, /<BalancedText style=\{styles\.ctaTitle\} cjkSize=\{([\d.]+)\} cjkWeight="500">\{t\.home\.ctaTitle\}/, 'CTA heading'), 18);
    assert.equal(sizeOf(garden, /cjkSize=\{([\d.]+)\}>\{t\.home\.orWrite\}/, 'detailed-entry parent text'), 15);
    assert.equal(sizeOf(garden, /style=\{styles\.underline\} cjkSize=\{([\d.]+)\}>\{t\.home\.detailedEntry\}/, 'detailed-entry link'), 15);
    assert.equal(sizeOf(garden, /<DreamRow [^\n]*titleCjkSize=\{([\d.]+)\}/, 'recent dream rows'), 18);
    assert.equal(sizeOf(garden, /styles\.quoteText\} cjkRole="paragraph" cjkSize=\{([\d.]+)\}>/, 'Reflection quote'), 15);
    // Record (one footer shared by Quick and Detailed)
    assert.equal(sizeOf(record, /cjkSize=\{([\d.]+)\} cjkWeight="500">\{vt\.speak\}/, 'Speak'), 13);
    assert.equal(sizeOf(record, /cjkSize=\{([\d.]+)\}>\{t\.record\.useSample\}/, 'Use sample dream'), 13);
    assert.equal((record.match(/const textField = \(hero: boolean\)/g) ?? []).length, 1, 'one footer for both modes');
    assert.match(record, /\{textField\(true\)\}/);
    assert.match(record, /\{textField\(false\)\}/);
    // Collection filter labels (counts are Latin digits: unchanged)
    assert.equal(sizeOf(collection, /<Chip key=\{f\} marker=\{false\}.*cjkSize=\{([\d.]+)\} \/>/, 'rarity filter labels'), 13);
    const chip = read('src', 'components', 'ui', 'Chip.tsx');
    assert.match(chip, /\{count !== undefined && <AppText variant="small" color=\{fg\} style=\{\{ opacity: 0\.7 \}\}>\{count\}<\/AppText>\}/, 'count text has no override');
    // The overrides are CJK-only: rendered through cjkTextStyle at exactly these sizes, weights unchanged.
    for (const [style, size, weight] of [
      [{ fontFamily: fonts.display, fontSize: 21 }, 18, '400'],
      [{ fontFamily: fonts.display, fontSize: 26 }, 18, '500'],
      [type.small, 15, '400'],
      [{ fontFamily: fonts.display, fontSize: 20 }, 18, '400'],
      [{ fontFamily: fonts.displayItalic, fontSize: 20 }, 15, '400'],
      [{ ...type.caption, fontFamily: fonts.bodySemibold }, 13, '500'],
      [type.caption, 13, '400'],
      [type.small, 13, '400'],
    ]) {
      const s = cjkTextStyle(style, undefined, 'zh', size, weight === '500' ? '500' : undefined);
      assert.equal(s.fontSize, size);
      assert.equal(s.fontWeight, weight);
      assert.equal(s.fontFamily, 'PingFang SC');
    }
  });
  test('FT2 scope: Calendar rows, emotion/symbol/More chips, the greeting and English typography are unchanged', () => {
    const calendar = read('src', 'app', 'calendar.tsx');
    assert.match(calendar, /<DreamRow /);
    assert.doesNotMatch(calendar, /titleCjkSize/, 'Calendar keeps the default row title size');
    const row = read('src', 'components', 'ui', 'DreamRow.tsx');
    assert.match(row, /numberOfLines=\{1\} cjkSize=\{titleCjkSize\}>\{dream\.title\}/, 'override only when a screen passes one');
    assert.match(row, /title: \{ fontFamily: fonts\.display, fontSize: 20, lineHeight: 23/, 'English row title unchanged');
    assert.equal(cjkTextStyle({ fontFamily: fonts.display, fontSize: 20 }).fontSize, 20, 'Calendar Chinese row titles stay 20 pt');
    const mood = read('src', 'components', 'ui', 'MoodSelector.tsx');
    assert.match(mood, /export const MOOD_CJK_SIZE = 12\.5;/, 'Emotion and More stay 12.5 pt');
    assert.match(read('src', 'components', 'ui', 'Chip.tsx'), /cjkSize \?\? \(size === 'tag' \? 12\.5 : 13\.5\)/, 'Symbols/Tags 12.5 pt; chip padding and heights untouched');
    assert.equal(cjkTextStyle(type.hero).fontSize, 30, 'Garden greeting stays 30 pt');
    const garden = read('src', 'app', '(tabs)', 'index.tsx');
    for (const [k, v] of [['latestTitle', 21], ['ctaTitle', 26], ['quoteText', 20]]) {
      assert.match(garden, new RegExp(`${k}: \\{[^}]*fontSize: ${v}\\b`), `English ${k} still ${v} pt`);
    }
    assert.match(garden, /<BalancedText style=\{styles\.ctaTitle\}/, 'natural Chinese wrapping kept');
  });
});

