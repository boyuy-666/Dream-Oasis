import { Redirect } from 'expo-router';
import React from 'react';

/**
 * Development-only Voice Lab. In release builds `__DEV__` is false: the route redirects to the
 * Garden and the lab (with its sample audio) is stripped from the bundle, so it cannot be
 * reached even by typing the URL.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const VoiceLabScreen: React.ComponentType | null = __DEV__ ? require('@/voice/lab/VoiceLabScreen').VoiceLabScreen : null;

export default function VoiceLabRoute() {
  if (!__DEV__ || !VoiceLabScreen) return <Redirect href="/" />;
  return <VoiceLabScreen />;
}
