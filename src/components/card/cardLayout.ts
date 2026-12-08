/**
 * Text layout rules for the Dream Card face, as pure functions (unit-tested). The card keeps its
 * 300 × 452 proportions and artwork; only how much text fits is decided here.
 *
 * - The title may wrap to two lines on the card (then it is truncated; the detail view always
 *   shows the full title).
 * - CJK titles are set by the shared CJK typography (system font at the semantic CJK size:
 *   ≈ 21.5–22 pt on the 252–268 pt detail/reveal cards, 17–18 pt on grid cards, 1.3× line height).
 * - When the title needs two lines, the Reflection preview drops to one line and the body gaps
 *   tighten, so the Element / Emotion row and the date rule stay inside the frame. The estimate
 *   below is only the first guess: DreamCard re-applies the rule with the title's measured line
 *   count (`cardBodyLayout`), and the Reflection can shrink as a last resort, never the metadata.
 */
import { cjkDominantScript, cjkFontSize, isCJKChar } from '@/theme/cjk';
import { fonts } from '@/theme/typography';


/** Cards narrower than this use the compact (grid) layout. */
export const COMPACT_CARD_WIDTH = 230;

export interface CardTextLayout {
  compact: boolean;
  cjk: boolean;
  /** Latin title size before CJK adjustment (AppText applies the semantic CJK size, cjkFontSize). */
  titleSize: number;
  /** Rendered title size (after the CJK adjustment when the title contains CJK). */
  renderedTitleSize: number;
  titleLineHeight: number;
  titleLines: 2;
  /** Estimated lines the title needs at this width (1 or 2). */
  estimatedTitleLines: 1 | 2;
  reflectionLines: 0 | 1 | 2;
  /** Gap between body rows, in points. */
  bodyGap: number;
}

/** Rough advance widths: CJK glyphs are ≈ 1 em, Instrument Serif Latin ≈ 0.48 em. */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += isCJKChar(ch) ? 1 : ch === ' ' ? 0.26 : 0.48;
  return em * fontSize;
}

export function cardTextLayout(title: string, width: number): CardTextLayout {
  const cq = width / 100;
  const compact = width < COMPACT_CARD_WIDTH;
  const cjk = cjkDominantScript(title) !== null; // same rule as AppText, so metrics match the font used
  const titleSize = compact ? Math.max(15, 10.6 * cq) : 9.6 * cq;
  // Grid thumbnails: 17–18 pt, growing with the card width; larger cards follow cjkFontSize.
  const renderedTitleSize = !cjk ? titleSize
    : compact ? Math.min(18, Math.max(17, Math.round(titleSize * 0.92 * 2) / 2)) : cjkFontSize(titleSize, fonts.display);
  const titleLineHeight = cjk ? Math.ceil(renderedTitleSize * 1.3) : titleSize * 1.04;
  // Text column: card minus frame padding (2 × 3cq) and body padding (2 × 5cq or 2 × 6cq).
  const available = (100 - 6 - (compact ? 12 : 10)) * cq;
  const estimatedTitleLines = estimateTextWidth(title, renderedTitleSize) > available ? 2 : 1;
  const reflectionLines = compact ? 0 : estimatedTitleLines === 2 ? 1 : 2;
  const bodyGap = (compact ? 2 : estimatedTitleLines === 2 ? 1.8 : 2.4) * cq;
  return { compact, cjk, titleSize, renderedTitleSize, titleLineHeight, titleLines: 2, estimatedTitleLines, reflectionLines, bodyGap };
}

/**
 * Reflection lines and body gap for a title that actually rendered on `titleLines` lines (from
 * the title's text layout; null until measured, then the estimate is used).
 */
export function cardBodyLayout(layout: CardTextLayout, width: number, titleLines: number | null): Pick<CardTextLayout, 'reflectionLines' | 'bodyGap'> {
  if (layout.compact || titleLines === null) return { reflectionLines: layout.reflectionLines, bodyGap: layout.bodyGap };
  const twoLines = titleLines >= 2;
  return { reflectionLines: twoLines ? 1 : 2, bodyGap: (twoLines ? 1.8 : 2.4) * (width / 100) };
}
