/**
 * CJK-aware typography. Instrument Serif / Instrument Sans have no CJK glyphs: iOS would fall
 * back glyph by glyph but keep Latin metrics, italic, uppercase letter spacing and sizes tuned
 * for a narrow serif, which made Chinese titles look oversized and crowded.
 *
 * When CJK is a text's main writing system (decided from the text itself, never from the UI
 * locale; see i18n/script.ts), it is set in the iOS system font for that script — PingFang SC
 * for Chinese, Hiragino Sans for Japanese, Apple SD Gothic Neo for Korean; all on every iPhone,
 * nothing is downloaded or bundled — with: a matching weight (never heavier than semibold), no
 * italic, no letter spacing, no uppercase transform, semantic sizes (large headings reduced most;
 * see cjkFontSize) and a comfortable line height (≈1.25–1.3× titles, ≈1.6× paragraphs). Mostly-Chinese text with a few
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
/** CJK weights: Regular (400), Medium (500) and, for deliberate emphasis only, Semibold (600). */
export type CjkWeight = '400' | '500' | '600';

/** Japanese and Korean weights by Latin font family (unchanged since Milestone 3.2). */
const WEIGHT: Record<string, CjkWeight> = {
  [fonts.display]: '500',
  [fonts.displayItalic]: '400',
  [fonts.body]: '400',
  [fonts.bodyMedium]: '500',
  [fonts.bodySemibold]: '600',
  [fonts.bodyBold]: '600', // "not excessively bold"
};
/**
 * Chinese (PingFang SC) weights: large headings — the Garden greeting, page titles, dream card
 * titles — are Regular, like body text and the Reflection; smaller section headings and buttons
 * are Medium (CJK_VARIANT_WEIGHT, or an explicit weight); Semibold stays for deliberate emphasis
 * (semibold/bold body styles such as eyebrow labels, selected chips, strong text).
 */
const WEIGHT_ZH: Record<string, CjkWeight> = { ...WEIGHT, [fonts.display]: '400' };
/** Chinese weights for AppText variants that differ from their font family's default. */
export const CJK_VARIANT_WEIGHT: Partial<Record<string, CjkWeight>> = { heading: '500', button: '500' };
/**
 * Semantic CJK sizes (Milestone 3.2.1). Chinese system glyphs fill the whole em box and read
 * larger and heavier than Instrument Serif at the same point size, and the difference grows with
 * size — so large display text is reduced most, small text barely or not at all. Piecewise-linear
 * curves from the Latin design size to the CJK size (points; interpolated, rounded to 0.5):
 *
 *   display (Instrument Serif)  ≤20 → same · 22 → 21 · 26 → 22 · 30 → 26 · 40 → 30 · then ×0.75
 *     e.g. hero 40 → 30, screen title 30 → 26, section heading 22 → 21, feature heading 26 → 22,
 *     dream titles 20–21 → 20–20.5, detail-card title 24–25.7 → 21.5–22, grid-card title 17.4 → 17.5
 *   display italic (quotes)     ≤16 → ×0.94 · 20 → 17.5 · 26 → 22 · then as display
 *     e.g. Reflection quote 19 → 17, Garden quote 20 → 17.5; greeting accent 40 → 30 (matches hero)
 *   body (Instrument Sans)      ≤14 → same · 16 → 15 · then −1 (body and buttons 16 → 15)
 *     (secondary 14 / 13, labels and navigation 11 stay as designed)
 */
const DISPLAY_CURVE: [number, number][] = [[0, 0], [20, 20], [22, 21], [26, 22], [30, 26], [40, 30]];
const ITALIC_CURVE: [number, number][] = [[0, 0], [16, 15], [20, 17.5], [26, 22], [30, 26], [40, 30]];
const BODY_CURVE: [number, number][] = [[0, 0], [14, 14], [16, 15], [40, 39]];
const LINE: Record<CjkRole, number> = { title: 1.3, paragraph: 1.6, ui: 1.4 };
/** Large headings (≥ 26 pt CJK) use a tighter title line height. */
const LARGE_TITLE = 26;
const LARGE_TITLE_LINE = 1.25;

const round = (n: number) => Math.round(n * 2) / 2;

function onCurve(curve: [number, number][], size: number): number {
  for (let i = 1; i < curve.length; i += 1) {
    const [x0, y0] = curve[i - 1];
    const [x1, y1] = curve[i];
    if (size <= x1) return y0 + ((size - x0) * (y1 - y0)) / (x1 - x0);
  }
  const [xl, yl] = curve[curve.length - 1];
  return (size * yl) / xl;
}

/** The CJK point size for a text designed at `size` in `family` (see the curves above). */
export function cjkFontSize(size: number, family: string = fonts.body): number {
  if (family === fonts.displayItalic) return round(onCurve(ITALIC_CURVE, size));
  if (DISPLAY.has(family)) return round(onCurve(DISPLAY_CURVE, size));
  return round(onCurve(BODY_CURVE, size));
}

/** Default role for a style: display serif → title (small italic → paragraph); body text by size. */
export function defaultCjkRole(style: TextStyle): CjkRole {
  const size = style.fontSize ?? 16;
  if (style.fontFamily === fonts.displayItalic) return size >= 24 ? 'title' : 'paragraph';
  if (style.fontFamily && DISPLAY.has(style.fontFamily)) return 'title';
  return size <= 13 ? 'ui' : 'paragraph';
}

/**
 * The CJK version of a (flattened) text style: semantic size (or an explicit `size` chosen for a
 * specific layout), the role's comfortable line height, medium weight for display headings.
 */
export function cjkTextStyle(style: TextStyle, role: CjkRole = defaultCjkRole(style), script: CjkScript = 'zh', size?: number, weight?: CjkWeight): TextStyle {
  const family = style.fontFamily ?? fonts.body;
  const fontSize = size ?? cjkFontSize(style.fontSize ?? 16, family);
  const line = role === 'title' && fontSize >= LARGE_TITLE ? LARGE_TITLE_LINE : LINE[role];
  return {
    ...style,
    fontFamily: CJK_FONT_FAMILIES[script],
    // An explicit weight applies to Chinese only; Japanese and Korean keep their family weights.
    fontWeight: (script === 'zh' ? weight ?? WEIGHT_ZH[family] : WEIGHT[family]) ?? style.fontWeight ?? '400',
    fontStyle: 'normal',
    fontSize,
    lineHeight: Math.ceil(fontSize * line),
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

/**
 * The text that decides a text input's typography: its content once it has any visible
 * characters, otherwise its placeholder (an empty controlled input shows the placeholder, so a
 * Chinese placeholder must get the Chinese typography). Only used for the decision — the value
 * itself is never changed or trimmed.
 */
export function inputTypographyText(value: string | null | undefined, placeholder: string | null | undefined): string {
  return value && value.trim() ? value : placeholder ?? '';
}

/**
 * Chinese/Japanese/Korean size for dream-writing inputs (multiline): one consistent 17 pt for the
 * placeholder and the text, so the font never changes size on the first keystroke. Single-line
 * inputs follow cjkFontSize (16 → 15).
 */
export const CJK_DREAM_INPUT_SIZE = 17;
