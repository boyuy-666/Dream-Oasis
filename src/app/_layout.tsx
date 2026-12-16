import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic, useFonts } from '@expo-google-fonts/instrument-serif';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { StorageErrorScreen } from '@/components/ui';
import { loadLocale } from '@/i18n/localeStore';
import { DreamsProvider, useDreams } from '@/store/DreamsContext';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Shell() {
  const [fontsLoaded, fontError] = useFonts({
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
  });
  const { status, loadFailed, retry } = useDreams();
  // The saved language is read before the splash hides, so the first frame is already in it.
  const [localeReady, setLocaleReady] = useState(false);
  useEffect(() => {
    let alive = true;
    loadLocale().finally(() => { if (alive) setLocaleReady(true); });
    return () => { alive = false; };
  }, []);
  // Dreams are settled once loaded or failed; a Retry after a failure keeps the error screen up.
  const dreamsSettled = status !== 'loading' || loadFailed;
  const done = (fontsLoaded || !!fontError) && dreamsSettled && localeReady;

  useEffect(() => {
    if (done) SplashScreen.hideAsync().catch(() => {});
  }, [done]);

  if (!done) return null;
  // Stored dreams could not be loaded: no route is mounted (direct links included), nothing is
  // written, and Retry reads storage again.
  if (status !== 'ready') return <StorageErrorScreen retrying={status === 'loading'} onRetry={retry} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="reveal/[id]" options={{ animation: 'fade', presentation: 'fullScreenModal', gestureEnabled: false }} />
      <Stack.Screen name="card/[id]" options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.surface } }} />
      {/* Dream Calendar: opened from Collection (not a tab). */}
      <Stack.Screen name="calendar" />
      {/* Full-screen so unsaved edits are only left through guarded exits (Cancel / back). */}
      <Stack.Screen name="edit/[id]" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DreamsProvider>
        <Shell />
      </DreamsProvider>
    </SafeAreaProvider>
  );
}
