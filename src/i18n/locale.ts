/**
 * App UI locale: a lightweight, centralized preference (AsyncStorage, no extra dependencies).
 *
 * The UI locale and the speech-recognition language are separate concepts:
 * - `AppLocale` decides which language the interface is written in (English, Simplified Chinese).
 * - The speech language (`SpeechLanguage`, stored by `voice/preferences`) is what Whisper listens
 *   for. By default it follows the UI locale, and choosing a UI language updates it, but it is kept
 *   on its own so recognition can offer more languages later without new UI locales.
 *
 * Only the voice feature is localized so far; the rest of the app is still English.
 */
import type { SpeechLanguage } from '@/voice/engine/types';
import { KeyValueStorage, saveVoiceLanguage } from '@/voice/preferences';

export type AppLocale = 'en' | 'zh-Hans';

/** UI locales offered in Settings, each named in its own language. */
export const APP_LOCALES: readonly { id: AppLocale; nativeName: string }[] = [
  { id: 'en', nativeName: 'English' },
  { id: 'zh-Hans', nativeName: '简体中文' },
];

export const DEFAULT_APP_LOCALE: AppLocale = 'en';
export const APP_LOCALE_KEY = 'dream-oasis:app-locale:v1';

export function parseAppLocale(value: string | null | undefined): AppLocale | null {
  return APP_LOCALES.some((l) => l.id === value) ? (value as AppLocale) : null;
}

/**
 * Best match for a device language tag (BCP 47, e.g. `zh-Hans-CN`, `zh-CN`, `en-GB`). Any Chinese
 * tag maps to Simplified Chinese for now (the only Chinese UI locale); everything else to English.
 */
export function localeFromTag(tag: string | null | undefined): AppLocale {
  const t = (tag ?? '').toLowerCase();
  if (t === 'zh' || t.startsWith('zh-') || t.startsWith('zh_')) return 'zh-Hans';
  return DEFAULT_APP_LOCALE;
}

/** The device's language as reported by Intl (Hermes); English when unavailable. */
export function deviceLanguageTag(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale ?? null;
  } catch {
    return null;
  }
}

/** Default speech-recognition language for a UI locale. */
export function speechLanguageForLocale(locale: AppLocale): SpeechLanguage {
  return locale === 'zh-Hans' ? 'zh' : 'en';
}

/**
 * Reads the stored UI locale. When none is stored yet (first launch of this version), the
 * device language is used and saved, and the speech language is initialized to follow it.
 */
export async function loadAppLocale(storage: KeyValueStorage, deviceTag: string | null): Promise<AppLocale> {
  let stored: AppLocale | null = null;
  try {
    stored = parseAppLocale(await storage.getItem(APP_LOCALE_KEY));
  } catch {
    return localeFromTag(deviceTag);
  }
  if (stored) return stored;
  const initial = localeFromTag(deviceTag);
  await saveAppLocale(storage, initial);
  return initial;
}

/** Saves the UI locale and makes speech recognition follow it. Best effort. */
export async function saveAppLocale(storage: KeyValueStorage, locale: AppLocale): Promise<void> {
  try {
    await storage.setItem(APP_LOCALE_KEY, locale);
  } catch {
    // Not critical: the choice applies for this session.
  }
  await saveVoiceLanguage(storage, speechLanguageForLocale(locale));
}
