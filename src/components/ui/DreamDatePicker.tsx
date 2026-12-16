import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '@/i18n/useI18n';
import { colors, radius, spacing } from '@/theme';
import {
  addMonths, compareMonths, confirmableDate, currentMonth, DateKey, formatKeyWeekday, initialPickerDate, monthOf, todayKey, yesterdayKey,
} from '@/utils/dreamDates';
import { AppText } from './AppText';
import { Button } from './Button';
import { CalendarGrid, MonthHeader } from './CalendarGrid';
import { Chip } from './Chip';

interface Props {
  visible: boolean;
  /**
   * The committed date (YYYY-MM-DD). The picker edits a draft copy of it. When it is null (an
   * Unknown Date), invalid or no longer selectable (in the future), the picker opens on the
   * current month with no day selected, and Confirm stays disabled until the user picks a day.
   * Opening, cancelling or dismissing it never assigns a date, and no date is ever substituted.
   */
  value: DateKey | null;
  onConfirm: (key: DateKey) => void;
  onCancel: () => void;
  title?: string;
}

/**
 * Night Garden date picker for "when did you dream?".
 * Draft-based: selecting a day only changes the draft; Confirm Date commits, Cancel / backdrop /
 * Android back discard the draft. Future days are disabled.
 */
export function DreamDatePicker({ visible, value, onConfirm, onCancel, title }: Props) {
  const { t } = useI18n();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      {/* Mounted only while open, so each opening starts a fresh draft from the committed value. */}
      {visible ? <PickerBody value={value} onConfirm={onConfirm} onCancel={onCancel} title={title ?? t.datePicker.title} /> : null}
    </Modal>
  );
}

function PickerBody({ value, onConfirm, onCancel, title }: Omit<Props, 'visible'> & { title: string }) {
  const { t, locale } = useI18n();
  const now = new Date();
  const today = todayKey(now);
  const initial = initialPickerDate(value, now);
  const [draft, setDraft] = useState<DateKey | null>(initial);
  const [month, setMonth] = useState(() => (initial ? monthOf(initial) : currentMonth(now)));
  const [enter] = useState(() => new Animated.Value(0));
  const canNext = compareMonths(month, currentMonth(now)) < 0;
  const insets = useSafeAreaInsets();
  // Chinese: smaller title / month / subtitle and denser rows (English picker unchanged).
  const zh = locale === 'zh-Hans';

  useEffect(() => {
    let anim: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        anim = Animated.timing(enter, { toValue: 1, duration: reduced ? 0 : 240, easing: Easing.out(Easing.cubic), useNativeDriver: true });
        anim.start();
      })
      .catch(() => enter.setValue(1));
    return () => anim?.stop();
  }, [enter]);

  const jump = (key: DateKey) => { setDraft(key); setMonth(monthOf(key)); };
  const yesterday = yesterdayKey(now);

  return (
    <View style={[styles.backdrop, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.md }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel={t.datePicker.cancelA11y} accessibilityRole="button" />
      <Animated.View
        accessibilityViewIsModal
        style={[styles.panel, { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}
      >
        {/* Scrolls only when the panel does not fit (small screens, large accessibility text). */}
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <View style={styles.copy}>
            <AppText variant="title" accessibilityRole="header" cjkSize={22}>{title}</AppText>
            <AppText variant="small" color={colors.textSecondary} accessibilityLiveRegion="polite" cjkSize={13}>{draft ? formatKeyWeekday(draft, locale) : value === null ? t.common.unknownDate : t.datePicker.noneSelected}</AppText>
          </View>

          <MonthHeader month={month} onPrev={() => setMonth(addMonths(month, -1))} onNext={() => canNext && setMonth(addMonths(month, 1))} canNext={canNext} titleCjkSize={18} />
          <CalendarGrid month={month} selected={draft} today={today} onSelect={setDraft} dense={zh} />

          <View style={styles.shortcuts}>
            <Chip label={t.datePicker.yesterday} marker={false} selected={draft === yesterday} onPress={() => jump(yesterday)} />
            <Chip label={t.datePicker.today} marker={false} selected={draft === today} onPress={() => jump(today)} />
          </View>

          <View style={styles.actions}>
            <Button
              label={t.datePicker.confirm}
              disabled={!confirmableDate(draft, now)}
              onPress={() => {
                // Re-checked at the moment of confirmation: a day that is no longer selectable is
                // refused (the user chooses again), never replaced by today or another day.
                const chosen = confirmableDate(draft, new Date());
                if (chosen) onConfirm(chosen);
                else setDraft(null);
              }}
            />
            <Button label={t.common.cancel} variant="secondary" onPress={onCancel} />
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, backgroundColor: colors.scrim },
  panel: {
    width: '100%',
    maxWidth: 390,
    maxHeight: '100%',
    padding: spacing.lg - 4,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 12,
  },
  body: { gap: spacing.md },
  copy: { gap: 4 },
  shortcuts: { flexDirection: 'row', gap: 8 },
  actions: { gap: 10 },
});
