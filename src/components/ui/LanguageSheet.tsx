import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_LOCALES, AppLocale } from '@/i18n/locale';
import { useI18n } from '@/i18n/useI18n';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

/**
 * Language picker sheet (Profile › Language). Each language is shown in its own name with a
 * checkmark on the current one; choosing one applies it to the whole app at once and closes.
 */
export function LanguageSheet({ visible, onSelect, onClose }: { visible: boolean; onSelect: (locale: AppLocale) => void; onClose: () => void }) {
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const [enter] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    enter.setValue(0);
    let anim: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        anim = Animated.timing(enter, { toValue: 1, duration: reduced ? 0 : 240, easing: Easing.out(Easing.cubic), useNativeDriver: true });
        anim.start();
      })
      .catch(() => enter.setValue(1));
    return () => anim?.stop();
  }, [visible, enter]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t.common.close} />
        <Animated.View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg), opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}
        >
          <View style={styles.grabber} />
          <View style={styles.head}>
            <AppText variant="heading" accessibilityRole="header">{t.profile.languageTitle}</AppText>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t.common.close} hitSlop={6}>
              <Icon name="close" size={18} color={colors.text} />
            </Pressable>
          </View>
          <AppText variant="small" color={colors.textSecondary}>{t.profile.languageBody}</AppText>
          <View style={styles.list} accessibilityRole="radiogroup">
            {APP_LOCALES.map((l, i) => {
              const selected = l.id === locale;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => onSelect(l.id)}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { backgroundColor: colors.paperA06 }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={l.nativeName}
                >
                  <AppText variant="body" color={selected ? colors.text : colors.textSecondary}>{l.nativeName}</AppText>
                  {selected ? <Icon name="check" size={18} color={colors.glow} weight={2.2} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: { gap: spacing.md, paddingTop: 10, paddingHorizontal: spacing.lg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.fernStrong },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  list: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSunk, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 54, paddingHorizontal: spacing.md },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
