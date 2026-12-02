import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND_EMBLEM } from '@/art/botanical';
import { AppText, Art, GlassCard, Icon, LanguageSheet, Screen, StatTile } from '@/components/ui';
import { APP_LOCALES } from '@/i18n/locale';
import { setAppLocale } from '@/i18n/localeStore';
import { useI18n } from '@/i18n/useI18n';
import { useDreams } from '@/store/DreamsContext';
import { colors, fonts, radius, spacing } from '@/theme';
import { dreamStats } from '@/utils/stats';

export default function ProfileScreen() {
  const router = useRouter();
  const { dreams } = useDreams();
  const { t, locale } = useI18n();
  const stats = dreamStats(dreams);
  const [languageOpen, setLanguageOpen] = useState(false);
  const currentLanguage = APP_LOCALES.find((l) => l.id === locale)?.nativeName ?? 'English';

  return (
    <Screen statusBarScrim>
      <Pressable onPress={() => router.navigate('/')} style={styles.back} accessibilityRole="button" hitSlop={8}>
        <Icon name="back" size={20} color={colors.textSecondary} />
        <AppText color={colors.textSecondary} style={{ fontFamily: fonts.bodyMedium }}>{t.profile.back}</AppText>
      </Pressable>
      <View style={styles.header}>
        <View style={styles.avatar}><Art xml={BRAND_EMBLEM} width={44} height={44} /></View>
        <AppText variant="title">{t.profile.name}</AppText>
        <AppText color={colors.textSecondary}>{t.profile.tagline}</AppText>
      </View>

      <View style={styles.stats}>
        <StatTile value={stats.total} label={t.stats.dreams} sub={t.stats.thisWeek(stats.thisWeek)} />
        <StatTile value={stats.streak} label={t.stats.nightStreak} spark={stats.week} />
        <StatTile value={stats.rarePlus} label={t.stats.rarePlus} sub={stats.legendary ? t.stats.legendaryCount(stats.legendary) : t.stats.epicCount(stats.epic)} />
      </View>

      <View style={styles.section}>
        <AppText variant="label" color={colors.textSecondary}>{t.profile.settings}</AppText>
        <View style={styles.group}>
          <Pressable
            onPress={() => setLanguageOpen(true)}
            style={({ pressed }) => [styles.settingRow, pressed && { backgroundColor: colors.paperA06 }]}
            accessibilityRole="button"
            accessibilityLabel={t.profile.languageA11y(currentLanguage)}
            accessibilityHint={t.profile.languageHint}
          >
            <AppText variant="body" style={{ flex: 1 }}>{t.profile.language}</AppText>
            <AppText variant="small" color={colors.textSecondary}>{currentLanguage}</AppText>
            <Icon name="chevron" size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>{t.profile.about}</AppText>
        <AppText variant="body">{t.profile.version(Constants.expoConfig?.version ?? '0.1.0')}</AppText>
        <View style={styles.privacy}>
          <Icon name="lock" size={14} color={colors.glow} />
          <AppText variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>{t.profile.privacy}</AppText>
        </View>
      </GlassCard>

      {__DEV__ ? (
        <Pressable
          onPress={() => router.push('/dev/voice-lab')}
          style={({ pressed }) => [styles.devRow, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Open Voice Lab, development only"
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="label" color={colors.textSecondary}>{t.profile.devOnly}</AppText>
            <AppText variant="bodyStrong">Voice Lab</AppText>
          </View>
          <Icon name="chevron" size={18} color={colors.textSecondary} />
        </Pressable>
      ) : null}

      <LanguageSheet
        visible={languageOpen}
        onClose={() => setLanguageOpen(false)}
        onSelect={(next) => { setAppLocale(next).catch(() => {}); setLanguageOpen(false); }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  header: { alignItems: 'center', gap: spacing.sm },
  avatar: { width: 84, height: 84, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(201,232,107,0.3)', marginBottom: spacing.xs },
  stats: { flexDirection: 'row', gap: 10 },
  section: { gap: 10 },
  group: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 54, paddingHorizontal: spacing.md },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  devRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
});
