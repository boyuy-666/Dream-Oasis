import type { AppLocale } from './locale';
import { useAppLocale } from './localeStore';
import { messagesFor, type Messages } from './messages';
import { voiceStrings, type VoiceStrings } from './voiceStrings';

export interface I18n {
  locale: AppLocale;
  /** App strings for the current locale (typed; see messages/en.ts). */
  t: Messages;
  /** Voice-feature strings for the current locale. */
  v: VoiceStrings;
}

/**
 * The centralized translation API for components. Re-renders when the language changes
 * (Profile › Language), so every screen updates immediately without a restart.
 */
export function useI18n(): I18n {
  const locale = useAppLocale();
  return { locale, t: messagesFor(locale), v: voiceStrings(locale) };
}
