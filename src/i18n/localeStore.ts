import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { AppLocale, deviceLanguageTag, loadAppLocale, localeFromTag, saveAppLocale } from './locale';

/**
 * The one app-wide UI locale. Starts from the device language, then the stored choice once
 * loaded; components re-render through `useAppLocale()` when it changes.
 */
let current: AppLocale = localeFromTag(deviceLanguageTag());
let loading: Promise<void> | null = null;
/** The user chose a language this session; a late load must not override it. */
let chosen = false;
const listeners = new Set<() => void>();

function publish(locale: AppLocale) {
  if (locale === current) return;
  current = locale;
  for (const l of listeners) l();
}

/** Loads the stored locale once (safe to call repeatedly). */
export function loadLocale(): Promise<void> {
  if (!loading) {
    loading = loadAppLocale(AsyncStorage, deviceLanguageTag())
      .then((locale) => { if (!chosen) publish(locale); })
      .catch(() => {});
  }
  return loading;
}

export function getAppLocale(): AppLocale {
  return current;
}

/** Changes the UI language (and the default speech language) and remembers it. */
export async function setAppLocale(locale: AppLocale): Promise<void> {
  chosen = true;
  publish(locale);
  await saveAppLocale(AsyncStorage, locale);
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
