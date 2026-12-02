import { Tabs } from 'expo-router';
import React from 'react';

import { TabBar } from '@/components/navigation/TabBar';
import { useI18n } from '@/i18n/useI18n';
import { colors } from '@/theme';

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: t.nav.garden }} />
      <Tabs.Screen name="record" options={{ title: t.nav.record }} />
      <Tabs.Screen name="collection" options={{ title: t.nav.collection }} />
      {/* Reached from the Home avatar; not shown in the tab bar. */}
      <Tabs.Screen name="profile" options={{ title: t.nav.profile }} />
    </Tabs>
  );
}
