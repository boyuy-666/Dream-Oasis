/**
 * Chinese script conversion for transcripts: Whisper often writes Mandarin in Traditional
 * characters; Dream Oasis presents Chinese transcripts in Simplified Chinese.
 *
 * - Local and offline: opencc-js 1.4.2 (pure JS; its `t2cn` entry only, the smallest
 *   Traditional → Simplified build). Licences: MIT (code) and Apache-2.0 (OpenCC dictionary
 *   data); see THIRD_PARTY_NOTICES.md.
 * - Character conversion only (`tw` → `cn`: Taiwan and OpenCC-standard Traditional characters to
 *   Simplified), never vocabulary replacement (that would rewrite the speaker's words).
 * - Applied once, to a new transcript Whisper detected as Chinese, before the editable review.
 *   Never applied to the user's edits, saved dreams, drafts or anything stored.
 * - Independent of the UI language. Text with Japanese kana or Korean Hangul is never converted
 *   (Japanese kanji must keep their forms); English and other languages pass through unchanged.
 * - If conversion fails, the original transcript is kept and the user can continue.
 */
import { Converter } from 'opencc-js/t2cn';

import { hasHangul, hasKana } from '@/i18n/script';

/** Converts a whole text. */
export type ScriptConverter = (text: string) => string;

/** What happened to a transcript (diagnostics only; never logged with the text). */
export type ScriptConversionResult = 'converted' | 'unchanged' | 'skipped' | 'failed';

/** Whisper language codes whose transcripts are Chinese. */
const CHINESE_CODES = new Set(['zh', 'yue']);

/** True when Whisper detected Chinese and the text contains no Japanese or Korean script. */
export function shouldConvertToSimplified(detectedLanguage: string | null | undefined, text: string): boolean {
  const code = (detectedLanguage ?? '').toLowerCase().split(/[-_]/)[0];
  return CHINESE_CODES.has(code) && !hasKana(text) && !hasHangul(text);
}

let shared: ScriptConverter | null = null;

/** The app's Traditional → Simplified converter (built on first use, ≈ 10 ms; then reused). */
export function traditionalToSimplified(): ScriptConverter {
  shared ??= Converter({ from: 'tw', to: 'cn' });
  return shared;
}

/**
 * A new transcript in the script it is presented in. `convert` is injectable for tests; by
 * default the shared OpenCC converter (created lazily, so a failure to build it is also caught).
 */
export function presentTranscript(
  text: string,
  detectedLanguage: string | null | undefined,
  convert: () => ScriptConverter = traditionalToSimplified,
): { text: string; conversion: ScriptConversionResult } {
  if (!shouldConvertToSimplified(detectedLanguage, text)) return { text, conversion: 'skipped' };
  try {
    const converted = convert()(text);
    // A missing or empty result for non-empty input is a failure, never shown to the user.
    if (typeof converted !== 'string' || (converted.length === 0 && text.length > 0)) return { text, conversion: 'failed' };
    return { text: converted, conversion: converted === text ? 'unchanged' : 'converted' };
  } catch {
    return { text, conversion: 'failed' };
  }
}
