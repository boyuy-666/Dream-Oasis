/**
 * Presentation-layer labels for fixed domain values. Stored identifiers (`common`, `peaceful`,
 * `Spirit`, `Water`…) are never changed or translated in storage; only what is shown changes.
 *
 * Three kinds of text, handled differently:
 * 1. User-authored content (dream text, custom titles, people, places, custom tags): never
 *    translated — shown exactly as saved.
 * 2. System-generated template content (card titles like "The Water Reverie", the Reflection
 *    sentence, elements, symbols, built-in tags): translated at display time, but only when the
 *    stored value matches a known template exactly; anything else is shown as stored.
 * 3. Internal metadata (ids, rarity keys, dates): formatted, never rewritten.
 */
import type { Mood, Rarity } from '@/data/types';

import type { AppLocale } from './locale';

type Labels<K extends string> = Record<AppLocale, Record<K, string>>;

const RARITY: Labels<Rarity> = {
  en: { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' },
  'zh-Hans': { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说' },
};

const MOOD: Labels<Mood> = {
  en: {
    peaceful: 'Peaceful', joyful: 'Joyful', curious: 'Curious', anxious: 'Anxious', scared: 'Scared',
    eerie: 'Eerie', sad: 'Sad', excited: 'Excited', confused: 'Confused', angry: 'Angry', nostalgic: 'Nostalgic',
    relieved: 'Relieved', lonely: 'Lonely', helpless: 'Helpless', embarrassed: 'Embarrassed', loved: 'Loved',
    overwhelmed: 'Overwhelmed', guilty: 'Guilty',
  },
  'zh-Hans': {
    peaceful: '平静', joyful: '喜悦', curious: '好奇', anxious: '焦虑', scared: '害怕',
    eerie: '诡异', sad: '悲伤', excited: '兴奋', confused: '困惑', angry: '愤怒', nostalgic: '怀旧',
    relieved: '释然', lonely: '孤独', helpless: '无助', embarrassed: '尴尬', loved: '被爱',
    overwhelmed: '不堪重负', guilty: '内疚',
  },
};

/** Elements as stored on cards by generateCard (English template values). */
export const ELEMENT_KEYS = ['Air', 'Water', 'Fire', 'Earth', 'Spirit'] as const;
type ElementKey = (typeof ELEMENT_KEYS)[number];
const ELEMENT: Labels<ElementKey> = {
  en: { Air: 'Air', Water: 'Water', Fire: 'Fire', Earth: 'Earth', Spirit: 'Spirit' },
  'zh-Hans': { Air: '风', Water: '水', Fire: '火', Earth: '土', Spirit: '心灵' },
};

/** Card symbols (generateCard) and built-in tag chips (SUGGESTED_TAGS), stored in English. */
export const SYMBOL_KEYS = [
  'Flight', 'Water', 'Ocean', 'Fire', 'Forest', 'House', 'Moon', 'Stars', 'Falling', 'Door', 'Mystery',
  'Stairs', 'Garden', 'Flying', 'Family', 'Animals', 'Light',
] as const;
type SymbolKey = (typeof SYMBOL_KEYS)[number];
const SYMBOL: Labels<SymbolKey> = {
  en: {
    Flight: 'Flight', Water: 'Water', Ocean: 'Ocean', Fire: 'Fire', Forest: 'Forest', House: 'House', Moon: 'Moon',
    Stars: 'Stars', Falling: 'Falling', Door: 'Door', Mystery: 'Mystery', Stairs: 'Stairs', Garden: 'Garden',
    Flying: 'Flying', Family: 'Family', Animals: 'Animals', Light: 'Light',
  },
  'zh-Hans': {
    Flight: '飞翔', Water: '水', Ocean: '海洋', Fire: '火', Forest: '森林', House: '房屋', Moon: '月亮',
    Stars: '星辰', Falling: '坠落', Door: '门', Mystery: '谜', Stairs: '楼梯', Garden: '花园',
    Flying: '飞翔', Family: '家人', Animals: '动物', Light: '光',
  },
};

/** Reflection meanings used by generateCard (each exact English phrase). */
export const MEANING_KEYS = [
  'a longing for freedom and perspective',
  'deep emotions moving beneath the surface',
  'the vastness of your inner world',
  'transformation and passion',
  'the unknown parts of yourself, waiting to be explored',
  'the structure of your sense of self',
  'intuition and cycles of change',
  'guidance and distant hopes',
  'a wish to let go of control',
  'a new opportunity or threshold',
  'a quiet message from your subconscious',
] as const;
type MeaningKey = (typeof MEANING_KEYS)[number];
const MEANING_ZH: Record<MeaningKey, string> = {
  'a longing for freedom and perspective': '对自由与开阔视野的渴望',
  'deep emotions moving beneath the surface': '在表面之下涌动的深层情绪',
  'the vastness of your inner world': '你内心世界的辽阔',
  'transformation and passion': '转变与激情',
  'the unknown parts of yourself, waiting to be explored': '你尚未探索、等待被发现的那部分自己',
  'the structure of your sense of self': '你自我认知的结构',
  'intuition and cycles of change': '直觉与变化的循环',
  'guidance and distant hopes': '指引与遥远的希望',
  'a wish to let go of control': '想要放下掌控的愿望',
  'a new opportunity or threshold': '新的机遇或门槛',
  'a quiet message from your subconscious': '来自潜意识的一条安静讯息',
};

const has = <K extends string>(table: Record<K, string>, key: string): key is K => Object.prototype.hasOwnProperty.call(table, key);

export function rarityLabel(rarity: string, locale: AppLocale): string {
  return has(RARITY[locale], rarity) ? RARITY[locale][rarity] : rarity;
}

/** Mood label; unknown keys are title-cased as before (never mislabelled as another mood). */
export function moodLabelFor(mood: string, locale: AppLocale): string {
  if (has(MOOD[locale], mood)) return MOOD[locale][mood];
  if (!mood) return locale === 'zh-Hans' ? '未知' : 'Unknown';
  return mood.charAt(0).toUpperCase() + mood.slice(1);
}

/** Element label for a stored element string; anything unknown is shown as stored. */
export function elementLabel(stored: string, locale: AppLocale): string {
  return has(ELEMENT[locale], stored) ? ELEMENT[locale][stored] : stored;
}

/** Built-in symbol / tag label; user-created tags are shown exactly as saved. */
export function symbolLabel(stored: string, locale: AppLocale): string {
  return has(SYMBOL[locale], stored) ? SYMBOL[locale][stored] : stored;
}

const TITLE_RE = /^The (\S+) (Reverie|Whisper)$/;
const TITLE_KIND_ZH = { Reverie: '遐想', Whisper: '低语' } as const;
/** generateCard's fallback title. */
export const UNNAMED_TITLE = 'Unnamed Dream';

/**
 * A card's generated title in the UI language. Only exact generateCard templates are translated
 * ("The Water Reverie" → "水之遐想", "Unnamed Dream" → "无名之梦"); titles taken from the user's
 * own words, and custom titles, are returned unchanged.
 */
export function generatedTitleLabel(stored: string, locale: AppLocale): string {
  if (locale === 'en') return stored;
  if (stored === UNNAMED_TITLE) return '无名之梦';
  const m = TITLE_RE.exec(stored);
  if (!m || !has(SYMBOL.en, m[1])) return stored;
  return `${SYMBOL['zh-Hans'][m[1] as SymbolKey]}之${TITLE_KIND_ZH[m[2] as keyof typeof TITLE_KIND_ZH]}`;
}

const REFLECTION_RE = /^This dream speaks of (.+)\. Its ([a-z]+) tone suggests your mind is processing something meaningful — notice how it echoes in your waking days\.$/;

/**
 * The stored Reflection in the UI language. The stored text is never changed; a translation is
 * shown only when it is exactly generateCard's template with a known meaning and mood. Older or
 * unexpected text is returned as stored (no guessing, no partial replacement).
 */
export function reflectionLabel(stored: string, locale: AppLocale): string {
  if (locale === 'en') return stored;
  const m = REFLECTION_RE.exec(stored);
  if (!m) return stored;
  const [, meaning, mood] = m;
  if (!has(MEANING_ZH, meaning) || !has(MOOD['zh-Hans'], mood)) return stored;
  return `这个梦诉说着${MEANING_ZH[meaning]}。它${MOOD['zh-Hans'][mood]}的基调表明，你的内心正在消化一些有意义的事——留意它如何在清醒的日子里回响。`;
}

/** First sentence of a Reflection (Latin or CJK punctuation), for short quotes. */
export function firstSentence(text: string): string {
  const m = /^(.+?(?:[.!?](?=\s|$)|[。！？]))/.exec(text.trim());
  return (m ? m[1] : text.trim()).replace(/[.。]$/, '');
}
