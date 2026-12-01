import type { SpeechLanguage } from './engine/types';

/** Remembered dictation language (English or Mandarin). Separate key; dream storage is untouched. */
export const VOICE_LANGUAGE_KEY = 'dream-oasis:voice-language:v1';
export const DEFAULT_VOICE_LANGUAGE: SpeechLanguage = 'en';

/** The subset of AsyncStorage this needs (injected so it is testable). */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function parseVoiceLanguage(value: string | null | undefined): SpeechLanguage | null {
  return value === 'en' || value === 'zh' ? value : null;
}

/** Reads the remembered language; anything missing, unknown or unreadable falls back to English. */
export async function loadVoiceLanguage(storage: KeyValueStorage): Promise<SpeechLanguage> {
  try {
    return parseVoiceLanguage(await storage.getItem(VOICE_LANGUAGE_KEY)) ?? DEFAULT_VOICE_LANGUAGE;
  } catch {
    return DEFAULT_VOICE_LANGUAGE;
  }
}

/** Remembers the language. Best effort: a failed write only means it is asked again next time. */
export async function saveVoiceLanguage(storage: KeyValueStorage, language: SpeechLanguage): Promise<void> {
  try {
    await storage.setItem(VOICE_LANGUAGE_KEY, language);
  } catch {
    // Not critical.
  }
}
