import { hashString, Motif, MOTIFS } from '@/art/botanical';
import { Dream, DreamDetails, Rarity } from '@/data/types';
import { elementLabel, generatedTitleLabel, moodLabelFor, reflectionLabel, symbolLabel } from '@/i18n/domain';
import type { AppLocale } from '@/i18n/locale';
import { DateKey, effectiveDreamDate } from '@/utils/dreamDates';
import { effectiveMoods } from '@/utils/moodSelection';

/**
 * Presentation model for Night Garden cards. Everything here is derived from the
 * stored dream at render time — stored records are never rewritten.
 */
export interface DreamView {
  id: string;
  no: number;
  /** Display title: the user's own title as saved, else the generated card title (translated if it is a known template). */
  title: string;
  motif: Motif;
  rarity: Rarity;
  element: string;
  /** Primary emotion label (first selected). */
  emotion: string;
  /** All selected emotion labels in order; the first is the primary. */
  emotions: string[];
  /** Reflection in the UI language when it is generateCard's template; otherwise exactly as stored. */
  reflection: string;
  /** Symbol labels for display (built-in symbols translated). */
  symbols: string[];
  /** Stored symbol values (for comparisons; never shown). */
  symbolKeys: string[];
  text: string;
  createdAt: string;
  /** Effective calendar day of the dream (stored dreamDate, else local day of createdAt), or null: Unknown Date. */
  dreamDate: DateKey | null;
  details?: DreamDetails;
}

const RULES: [RegExp, Motif][] = [
  [/\b(library|libraries|books?|underwater|swim\w*|lakes?)\b/, 'lake'],
  [/\b(fly|flying|flew|flight|wings?|moths?|butterfl\w+|birds?|choir|sing\w*)\b/, 'moths'],
  [/\b(oceans?|seas?|water\w*|rivers?|pools?|stair\w*|tides?|flood\w*|waves?)\b/, 'tide'],
  [/\b(doors?|gates?|keys?|threshold)\b/, 'door'],
  [/\b(house|houses|home|grand\w*|greenhouse|roses?|garden\w*)\b/, 'greenhouse'],
  [/\b(forests?|ferns?|lanterns?|path\w*|woods|stars?)\b/, 'lantern'],
  [/\b(fall\w*|fell|petals?|drop\w*)\b/, 'petals'],
  [/\b(clocks?|late|time|hours?|mushrooms?)\b/, 'mushrooms'],
  [/\b(trees?|orchards?|glass|fruit\w*|bells?|fire)\b/, 'orchard'],
];

export function motifFor(d: Dream): Motif {
  // Edited dreams keep the motif they showed before their first edit.
  if (d.motif && (MOTIFS as string[]).includes(d.motif)) return d.motif as Motif;
  const hay = `${d.title ?? ''} ${d.text} ${d.card.symbols.join(' ')}`.toLowerCase();
  const hit = RULES.find(([re]) => re.test(hay));
  // Unmatched dreams still get varied art, chosen stably from the dream id.
  return hit ? hit[1] : MOTIFS[hashString(d.id) % (MOTIFS.length - 1)];
}

/**
 * Display model for one dream in a UI locale (English by default). Stored values are only read:
 * user-authored text is passed through unchanged; template values are translated for display.
 */
export function toDreamView(d: Dream, no: number, locale: AppLocale = 'en'): DreamView {
  const known = effectiveMoods(d);
  const label = (m: string) => moodLabelFor(m, locale);
  // Unreadable emotion data still shows its own stored value (or "Unknown"), never another mood.
  const emotions = known.length ? known.map(label) : [label(typeof d.mood === 'string' ? d.mood : '')];
  return {
    id: d.id,
    no,
    title: d.title || generatedTitleLabel(d.card.title, locale),
    motif: motifFor(d),
    rarity: d.card.rarity,
    element: elementLabel(d.card.element, locale),
    emotion: emotions[0],
    emotions,
    reflection: reflectionLabel(d.card.interpretation, locale),
    symbols: d.card.symbols.map((s) => symbolLabel(s, locale)),
    symbolKeys: d.card.symbols,
    text: d.text,
    createdAt: d.createdAt,
    dreamDate: effectiveDreamDate(d),
    details: d.details,
  };
}

/** Views for all dreams; card numbers follow recording order (oldest = Nº 001). */
export function toDreamViews(dreams: Dream[], locale: AppLocale = 'en'): DreamView[] {
  const order = [...dreams].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const no = new Map(order.map((d, i) => [d.id, i + 1]));
  return dreams.map((d) => toDreamView(d, no.get(d.id) ?? 0, locale));
}

export const padNo = (n: number) => String(n).padStart(3, '0');
export const RARITY_RANK: Record<Rarity, number> = { legendary: 4, epic: 3, rare: 2, common: 1 };
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
