import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius } from '@/theme';
import { cjkDominantScript } from '@/theme/cjk';
import { AppText } from './AppText';
import { Icon } from './Icon';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  count?: number;
  size?: 'md' | 'tag';
  /** Show the leading dot / check affordance (filters hide it). */
  marker?: boolean;
  /** Overrides the spoken label (defaults to the visible label). */
  accessibilityLabel?: string;
  /** Chinese label size override (e.g. 12.5 pt for emotion chips); Latin labels are unaffected. */
  cjkSize?: number;
}

/** Emotion, tag and filter chip. Selected = moth-paper fill (glow stays reserved for actions). */
export function Chip({ label, selected, onPress, count, size = 'md', marker = true, accessibilityLabel, cjkSize }: Props) {
  const fg = selected ? colors.mossNight : colors.textSecondary;
  // Chinese labels (2–4 glyphs) read larger than Instrument Sans: slightly smaller text and padding.
  const cjk = cjkDominantScript(label) !== null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (count !== undefined ? `${label}, ${count}` : label)}
      accessibilityState={{ selected: !!selected }}
      hitSlop={4}
      disabled={!onPress}
      onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress?.(); }}
      style={({ pressed }) => [styles.chip, size === 'tag' && styles.tag, cjk && (size === 'tag' ? styles.tagCjk : styles.chipCjk), selected && styles.selected, pressed && { opacity: 0.8 }]}
    >
      {marker && (selected ? <Icon name="check" size={14} color={fg} weight={2.2} /> : <View style={[styles.dot, { backgroundColor: fg }]} />)}
      <AppText variant={size === 'tag' ? 'caption' : 'small'} color={fg} style={selected && styles.bold} cjkSize={cjk ? cjkSize ?? (size === 'tag' ? 12.5 : 13.5) : undefined}>{label}</AppText>
      {count !== undefined && <AppText variant="small" color={fg} style={{ opacity: 0.7 }}>{count}</AppText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  tag: { minHeight: 32, paddingHorizontal: 12 },
  chipCjk: { paddingHorizontal: 12, gap: 5 },
  tagCjk: { paddingHorizontal: 10, gap: 5 },
  selected: { backgroundColor: colors.mothPaper, borderColor: colors.mothPaper },
  dot: { width: 7, height: 7, borderRadius: 4, opacity: 0.6 },
  bold: { fontFamily: 'InstrumentSans_600SemiBold' },
});
