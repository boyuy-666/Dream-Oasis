/**
 * CJK-aware typography. Instrument Serif / Instrument Sans have no CJK glyphs: iOS would fall
 * back glyph by glyph but keep Latin metrics, italic, uppercase letter spacing and sizes tuned
 * for a narrow serif, which made Chinese titles look oversized and crowded.
 *
 * When CJK is a text's main writing system (decided from the text itself, never from the UI
 * locale; see i18n/script.ts), it is set in the iOS system font for that script — PingFang SC
 * for Chinese, Hiragino Sans for Japanese, Apple SD Gothic Neo for Korean; all on every iPhone,
 * nothing is downloaded or bundled — with: a matching weight (never heavier than semibold), no
 * italic, no letter spacing, no uppercase transform, a slightly smaller size for display styles,
 * and a comfortable line height (≈1.3× titles, ≈1.6× paragraphs). Mostly-Chinese text with a few
 * English words uses the same font for consistent baselines; mostly-Latin text (and Latin-only
 * text) keeps the Instrument typography exactly as designed.
 * Pure functions (unit-tested); applied by AppText and TextField.
 */
import type { TextStyle } from 'react-native';

import { cjkDominantScript, hasCJK, isCJKChar, type CjkScript } from '@/i18n/script';

import { fonts } from './typography';

export { cjkDominantScript, hasCJK, isCJKChar };
export type { CjkScript };

/** iOS system Chinese font (Simplified Chinese), present on every iPhone. Dream Oasis targets iOS only. */
export const CJK_FONT_FAMILY = 'PingFang SC';
/** iOS system fonts per CJK script (never PingFang for Japanese or Korean text). */
export const CJK_FONT_FAMILIES: Record<CjkScript, string> = {
  zh: CJK_FONT_FAMILY,
  ja: 'Hiragino Sans',
  ko: 'Apple SD Gothic Neo',
};

/** How a text block is used: titles get tighter lines, paragraphs more air, UI labels in between. */
export type CjkRole = 'title' | 'paragraph' | 'ui';

const DISPLAY = new Set([fonts.display, fonts.displayItalic]);
const WEIGHT: Record<string, TextStyle['fontWeight']> = {
  [fonts.display]: '500',
  [fonts.displayItalic]: '400',
  [fonts.body]: '400',
  [fonts.bodyMedium]: '500',
  [fonts.bodySemibold]: '600',
  [fonts.bodyBold]: '600', // "not excessively bold"
};
/** Display serif sizes read small; PingFang at the same size reads larger. */
export const CJK_DISPLAY_SCALE = 0.94;
const LINE: Record<CjkRole, number> = { title: 1.3, paragraph: 1.6, ui: 1.4 };

const round = (n: number) => Math.round(n * 2) / 2;

/** Default role for a style: display serif → title (italic → paragraph); body text by size. */
export function defaultCjkRole(style: TextStyle): CjkRole {
  if (style.fontFamily === fonts.displayItalic) return 'paragraph';
  if (style.fontFamily && DISPLAY.has(style.fontFamily)) return 'title';
  return (style.fontSize ?? 16) <= 13 ? 'ui' : 'paragraph';
}

/**
 * The CJK version of a (flattened) text style. Explicit sizes are respected (display styles
 * scaled by CJK_DISPLAY_SCALE); line height grows to the role's comfortable minimum.
 */
export function cjkTextStyle(style: TextStyle, role: CjkRole = defaultCjkRole(style), script: CjkScript = 'zh'): TextStyle {
  const family = style.fontFamily ?? fonts.body;
  const display = DISPLAY.has(family);
  const size = round((style.fontSize ?? 16) * (display ? CJK_DISPLAY_SCALE : 1));
  const lineHeight = Math.ceil(size * LINE[role]);
  return {
    ...style,
    fontFamily: CJK_FONT_FAMILIES[script],
    fontWeight: WEIGHT[family] ?? style.fontWeight ?? '400',
    fontStyle: 'normal',
    fontSize: size,
    lineHeight,
    letterSpacing: 0,
    textTransform: 'none',
  };
}

/** Plain text of React children that are strings or numbers (nested elements are ignored). */
export function childrenText(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : '')).join('');
  return '';
}
