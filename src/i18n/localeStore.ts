import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { AppLocale, createLocalePersistence, DEFAULT_APP_LOCALE, loadAppLocale } from './locale';

/**
 * The one app-wide UI locale. Starts as English, then becomes the stored choice once loaded.
 * Every component that reads it through `useAppLocale()` / `useI18n()` re-renders immediately
 * when it changes — no restart, no navigation reset, no form reset.
 */
let current: AppLocale = DEFAULT_APP_LOCALE;
let loading: Promise<void> | null = null;
/** The user chose a language this session; a late load must not override it. */
let chosen = false;
const listeners = new Set<() => void>();
const persistence = createLocalePersistence(AsyncStorage);

function publish(locale: AppLocale) {
  if (locale === current) return;
  current = locale;
  for (const l of listeners) l();
}

/** Loads the stored locale once (safe to call repeatedly). */
export function loadLocale(): Promise<void> {
  if (!loading) {
    loading = loadAppLocale(AsyncStorage)
      .then((locale) => { if (!chosen) publish(locale); })
      .catch(() => {});
  }
  return loading;
}

export function getAppLocale(): AppLocale {
  return current;
}

/** Changes the UI language for the whole app immediately and remembers it (latest choice wins). */
export function setAppLocale(locale: AppLocale): Promise<void> {
  chosen = true;
  publish(locale);
  return persistence.select(locale);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Current UI locale; loads the stored choice on first use. */
export function useAppLocale(): AppLocale {
  const locale = useSyncExternalStore(subscribe, getAppLocale, getAppLocale);
  useEffect(() => { void loadLocale(); }, []);
  return locale;
}
