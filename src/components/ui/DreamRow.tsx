import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { renderArt } from '@/art/botanical';
import { rarityLabel } from '@/i18n/domain';
import { useI18n } from '@/i18n/useI18n';
import { colors, fonts } from '@/theme';
import { fmtRelative, isValidTimestamp } from '@/utils/dates';
import { DreamView } from '@/utils/dreamView';
import { AppText } from './AppText';
import { Art } from './Art';

export function RarityTag({ rarity }: { rarity: DreamView['rarity'] }) {
  const c = colors.rarity[rarity];
  const { locale } = useI18n();
  return (
    <View style={styles.tag}>
      <View style={[styles.tagDot, { backgroundColor: c }, rarity === 'legendary' && styles.tagGlow]} />
      <AppText variant="label" color={c} style={styles.tagText}>{rarityLabel(rarity, locale)}</AppText>
    </View>
  );
}

/**
 * Recent-dream row: specimen thumbnail, serif title, date · emotion, rarity tag.
 * `titleCjkSize` sets the Chinese title size for one screen (Garden); Latin titles are unaffected.
 */
export function DreamRow({ dream, onPress, first, titleCjkSize }: { dream: DreamView; onPress: () => void; first?: boolean; titleCjkSize?: number }) {
  const xml = useMemo(() => renderArt(dream.motif, dream.rarity, dream.id), [dream.motif, dream.rarity, dream.id]);
  const { t, locale } = useI18n();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t.card.rowA11y(dream.title, rarityLabel(dream.rarity, locale))} style={({ pressed }) => [styles.row, !first && styles.border, pressed && { opacity: 0.8 }]}>
      <View style={styles.thumb}><Art xml={xml} /></View>
      <View style={styles.body}>
        <AppText style={styles.title} numberOfLines={1} cjkSize={titleCjkSize}>{dream.title}</AppText>
        <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>{isValidTimestamp(dream.createdAt) ? fmtRelative(dream.createdAt, new Date(), locale) : t.common.unknownDate} · {dream.emotion}</AppText>
      </View>
      <RarityTag rarity={dream.rarity} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  thumb: { width: 52, height: 64, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSunk },
  body: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, color: colors.text },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagDot: { width: 7, height: 7, borderRadius: 4 },
  tagGlow: { shadowColor: colors.glow, shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  tagText: { letterSpacing: 1.3 },
});
