import type { SpeechLanguage } from './engine/types';

/**
 * Legacy (Milestones 3–3.1): a remembered dictation language. Since Milestone 3.2 production
 * transcription uses Whisper's automatic language detection and does not read this key; the
 * helpers remain for the shared `KeyValueStorage` type and so an old stored value is harmless.
 */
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

/**
 * Reads the remembered speech language; anything missing, unknown or unreadable falls back to
 * `fallback` (English unless the caller passes the language that follows the app language).
 */
export async function loadVoiceLanguage(storage: KeyValueStorage, fallback: SpeechLanguage = DEFAULT_VOICE_LANGUAGE): Promise<SpeechLanguage> {
  try {
    return parseVoiceLanguage(await storage.getItem(VOICE_LANGUAGE_KEY)) ?? fallback;
  } catch {
    return fallback;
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
