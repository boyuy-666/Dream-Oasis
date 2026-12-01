/**
 * Accuracy metrics for the Voice Lab: word error rate (English) and character error rate
 * (Mandarin), computed only against a reference text the tester typed. Without a reference
 * there is no score (null), never a guess.
 *
 * Normalisation (applied to the reference and the transcript alike):
 * - Unicode NFKC, so full-width forms (Ａ, １, ，) become their ordinary forms; then lower case.
 * - English (WER): curly apostrophes become `'`; every other punctuation mark or symbol
 *   (\p{P}, \p{S}, including hyphens and dashes) becomes a space; apostrophes inside a word are
 *   kept (`don't` ≠ `dont`), others are dropped; whitespace is collapsed; tokens are the words.
 *   Numbers are compared as written (`11` ≠ `eleven`), so write the reference the way Whisper
 *   is expected to output it, or read both forms as a known source of error.
 * - Mandarin (CER): punctuation, symbols and all whitespace are removed; every remaining
 *   character (Han, Latin letters, digits) is one token, counted by Unicode code point.
 *   Simplified and Traditional characters are NOT converted (梦 ≠ 夢): Whisper may answer in
 *   either script, so a script mismatch shows up as errors; `scriptMismatchHint` flags it.
 *
 * Rate = (substitutions + deletions + insertions) / reference tokens. It can exceed 1 when the
 * transcript adds many tokens.
 */
import type { SpeechLanguage } from '../engine/types';

export interface EditCounts {
  substitutions: number;
  deletions: number;
  insertions: number;
  /** Tokens that matched. */
  hits: number;
}

export interface ErrorRateResult extends EditCounts {
  metric: 'WER' | 'CER';
  /** (S + D + I) / N. */
  rate: number;
  errors: number;
  referenceTokens: number;
  hypothesisTokens: number;
}

const PUNCT_OR_SYMBOL = /[\p{P}\p{S}]/gu;
const CURLY_APOSTROPHES = /[‘’ʼ＇]/g;

export function normalizeEnglishWords(text: string): string[] {
  const cleaned = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(CURLY_APOSTROPHES, "'")
    .replace(/'/g, '\u0000') // protect apostrophes from the punctuation pass
    .replace(PUNCT_OR_SYMBOL, ' ')
    .replace(/\u0000/g, "'");
  return cleaned
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length > 0);
}

export function normalizeMandarinChars(text: string): string[] {
  const cleaned = text.normalize('NFKC').toLowerCase().replace(PUNCT_OR_SYMBOL, '').replace(/\s+/g, '');
  return Array.from(cleaned);
}

/** Levenshtein alignment over tokens with a full backtrace, so S / D / I are reported separately. */
export function alignTokens(reference: readonly string[], hypothesis: readonly string[]): EditCounts {
  const n = reference.length;
  const m = hypothesis.length;
  // dp[i][j] = edits to turn reference[0..i) into hypothesis[0..j)
  const dp: number[][] = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Array<number>(m + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = reference[i - 1] === hypothesis[j - 1];
      dp[i][j] = Math.min(dp[i - 1][j - 1] + (same ? 0 : 1), dp[i - 1][j] + 1, dp[i][j - 1] + 1);
    }
  }
  const counts: EditCounts = { substitutions: 0, deletions: 0, insertions: 0, hits: 0 };
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + (reference[i - 1] === hypothesis[j - 1] ? 0 : 1)) {
      if (reference[i - 1] === hypothesis[j - 1]) counts.hits++;
      else counts.substitutions++;
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      counts.deletions++;
      i--;
    } else {
      counts.insertions++;
      j--;
    }
  }
  return counts;
}

function score(metric: 'WER' | 'CER', ref: string[], hyp: string[]): ErrorRateResult | null {
  if (ref.length === 0) return null;
  const c = alignTokens(ref, hyp);
  const errors = c.substitutions + c.deletions + c.insertions;
  return { metric, ...c, errors, rate: errors / ref.length, referenceTokens: ref.length, hypothesisTokens: hyp.length };
}

/** English word error rate; null when the reference has no words. */
export function wordErrorRate(reference: string, hypothesis: string): ErrorRateResult | null {
  return score('WER', normalizeEnglishWords(reference), normalizeEnglishWords(hypothesis));
}

/** Mandarin character error rate; null when the reference has no characters. */
export function characterErrorRate(reference: string, hypothesis: string): ErrorRateResult | null {
  return score('CER', normalizeMandarinChars(reference), normalizeMandarinChars(hypothesis));
}

/** WER for English, CER for Mandarin. */
export function errorRateFor(language: SpeechLanguage, reference: string, hypothesis: string): ErrorRateResult | null {
  return language === 'zh' ? characterErrorRate(reference, hypothesis) : wordErrorRate(reference, hypothesis);
}

/**
 * A few common characters whose Simplified and Traditional forms differ. Used only to warn that a
 * high CER may come from the script rather than recognition; it is not a converter.
 */
const SIMPLIFIED = '梦这说话时们个来对会过还没为见里后发经问开关长';
const TRADITIONAL = '夢這說話時們個來對會過還沒為見裡後發經問開關長';

export type HanScript = 'simplified' | 'traditional' | 'unknown';

export function guessHanScript(text: string): HanScript {
  let s = 0;
  let t = 0;
  for (const ch of text) {
    const si = SIMPLIFIED.indexOf(ch);
    const ti = TRADITIONAL.indexOf(ch);
    if (si >= 0 && TRADITIONAL[si] !== ch) s++;
    if (ti >= 0 && SIMPLIFIED[ti] !== ch) t++;
  }
  if (s === t) return 'unknown';
  return s > t ? 'simplified' : 'traditional';
}

/** True when reference and transcript look like they use different Chinese scripts. */
export function scriptMismatchHint(reference: string, hypothesis: string): boolean {
  const a = guessHanScript(reference);
  const b = guessHanScript(hypothesis);
  return a !== 'unknown' && b !== 'unknown' && a !== b;
}
