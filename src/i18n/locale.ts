/**
 * App UI locale: a lightweight, centralized preference (AsyncStorage, no extra dependencies).
 *
 * Product decisions (Milestone 3.2):
 * - English is the default. The device / system language is never followed automatically and
 *   there is no "System default" option; users choose under Profile › Language.
 * - Supported UI locales: English and Simplified Chinese.
 * - The UI locale is independent of speech recognition: Whisper detects the spoken language by
 *   itself (see voice/flow/voiceFlow.ts), so changing the UI language never changes recognition.
 */
import type { KeyValueStorage } from '@/voice/preferences';

export type AppLocale = 'en' | 'zh-Hans';

/** UI locales offered in Settings, each named in its own language. */
export const APP_LOCALES: readonly { id: AppLocale; nativeName: string }[] = [
  { id: 'en', nativeName: 'English' },
  { id: 'zh-Hans', nativeName: '简体中文' },
];

export const DEFAULT_APP_LOCALE: AppLocale = 'en';
/** Unchanged since Milestone 3.1, so an existing valid choice is kept. */
export const APP_LOCALE_KEY = 'dream-oasis:app-locale:v1';

export function parseAppLocale(value: string | null | undefined): AppLocale | null {
  return APP_LOCALES.some((l) => l.id === value) ? (value as AppLocale) : null;
}

/**
 * Reads the stored UI locale. Missing, invalid or unreadable values give English; nothing is
 * written here (the device language is not consulted).
 */
export async function loadAppLocale(storage: Pick<KeyValueStorage, 'getItem'>): Promise<AppLocale> {
  try {
    return parseAppLocale(await storage.getItem(APP_LOCALE_KEY)) ?? DEFAULT_APP_LOCALE;
  } catch {
    return DEFAULT_APP_LOCALE;
  }
}

/** Saves the UI locale (best effort; a failed write only means the choice is not remembered). */
export async function saveAppLocale(storage: Pick<KeyValueStorage, 'setItem'>, locale: AppLocale): Promise<void> {
  try {
    await storage.setItem(APP_LOCALE_KEY, locale);
  } catch {
    // Not critical: the choice still applies for this session.
  }
}

/**
 * Ordered, latest-wins persistence for rapid switching: writes run one at a time, and a write
 * whose value has been superseded before it starts is skipped, so an older selection can never
 * land after a newer one. `flush()` resolves when the latest selection has been written.
 */
export function createLocalePersistence(storage: Pick<KeyValueStorage, 'setItem'>) {
  let latest: AppLocale | null = null;
  let written: AppLocale | null = null;
  let chain: Promise<void> = Promise.resolve();
  return {
    select(locale: AppLocale): Promise<void> {
      latest = locale;
      chain = chain.then(async () => {
        const target = latest;
        if (target === null || target === written) return;
        await saveAppLocale(storage, target);
        written = target;
      });
      return chain;
    },
    flush(): Promise<void> {
      return chain;
    },
  };
}
