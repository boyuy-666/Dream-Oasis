/**
 * Preferred line breaks for short catalogue texts (headings, intros). A translation may mark its
 * natural break point with BREAK_HINT (a zero-width space, invisible and harmless when the text
 * fits on one line). BalancedText turns hints into line breaks only when the text actually wraps
 * on the device, so Chinese never ends with an isolated "么？". Pure; never used on user content.
 */
export const BREAK_HINT = '\u200B';

export function hasBreakHints(text: string): boolean {
  return text.includes(BREAK_HINT);
}

/** The text broken at its hints (each hint becomes a line break). */
export function applyBreakHints(text: string): string {
  return text.split(BREAK_HINT).join('\n');
}

/** The text without hints (for comparisons and width estimates). */
export function stripBreakHints(text: string): string {
  return text.split(BREAK_HINT).join('');
}
