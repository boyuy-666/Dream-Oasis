import type { AppLocale } from '../locale';
import { en, type Messages } from './en';
import { zhHans } from './zh-Hans';

export type { Messages };

/** All UI strings per locale (voice-sheet strings: ../voiceStrings.ts). */
export const MESSAGES: Record<AppLocale, Messages> = { en, 'zh-Hans': zhHans };

/** Strings for a locale; anything unexpected falls back to English, never to raw keys. */
export function messagesFor(locale: AppLocale): Messages {
  return MESSAGES[locale] ?? en;
}
