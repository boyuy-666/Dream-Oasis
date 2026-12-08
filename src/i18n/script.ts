/**
 * Writing-system detection from the text itself (never from the UI language). Pure; used by the
 * CJK typography (theme/cjk.ts), the card layout and the transcript script conversion.
 */

/** Han, kana, Hangul, CJK punctuation and full-width forms. */
const CJK = /[\u2E80-\u2FDF\u3000-\u303F\u3040-\u30FF\u3100-\u312F\u3190-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]|[\uD840-\uD87F][\uDC00-\uDFFF]/;
/** Hiragana, katakana (incl. phonetic extensions and half-width forms): only Japanese uses them. */
const KANA = /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/;
/** Hangul jamo and syllables: Korean. */
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;
/** Latin letters, including accented ones. */
const LATIN = /[A-Za-z\u00C0-\u024F]/;

/** The CJK writing system of a text. Han-only text cannot be told apart and is treated as Chinese. */
export type CjkScript = 'zh' | 'ja' | 'ko';

export function hasCJK(text: string | null | undefined): boolean {
  return !!text && CJK.test(text);
}

/** True for a single CJK character (for width estimates). */
export function isCJKChar(ch: string): boolean {
  return CJK.test(ch);
}

export function hasKana(text: string | null | undefined): boolean {
  return !!text && KANA.test(text);
}

export function hasHangul(text: string | null | undefined): boolean {
  return !!text && HANGUL.test(text);
}

/** Which CJK script a text contains (Hangul → ko, kana → ja, other CJK → zh), or null. */
export function cjkScript(text: string | null | undefined): CjkScript | null {
  if (!hasCJK(text)) return null;
  if (hasHangul(text)) return 'ko';
  if (hasKana(text)) return 'ja';
  return 'zh';
}

/**
 * The CJK script when it is the text's main writing system, else null: at least one CJK
 * character for every four Latin letters (a CJK character carries about a syllable). So
 * "我梦见了 garden" is CJK, while an English paragraph that mentions 北京 keeps its Latin
 * typography (iOS draws the few CJK glyphs with its own fallback font).
 */
export function cjkDominantScript(text: string | null | undefined): CjkScript | null {
  const script = cjkScript(text);
  if (!script || !text) return null;
  let cjk = 0;
  let latin = 0;
  for (const ch of text) {
    if (CJK.test(ch)) cjk += 1;
    else if (LATIN.test(ch)) latin += 1;
  }
  return cjk * 4 >= latin ? script : null;
}
