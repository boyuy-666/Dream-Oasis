import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/useI18n';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Screen } from './Screen';

interface Props {
  /** A Retry is running. */
  retrying: boolean;
  onRetry: () => void;
}

/**
 * Shown instead of the app when the stored dreams could not be loaded. Nothing behind it is
 * reachable (no routes are mounted), and nothing is written while it is shown.
 */
export function StorageErrorScreen({ retrying, onRetry }: Props) {
  const { t } = useI18n();
  return (
    <Screen scroll={false} contentStyle={styles.center}>
      <View style={styles.copy}>
        <AppText variant="heading" center accessibilityRole="header">{t.storage.loadFailedTitle}</AppText>
        <AppText variant="body" color={colors.textSecondary} center>{t.storage.loadFailedBody}</AppText>
      </View>
      <Button label={t.storage.retry} loading={retrying} loadingLabel={t.storage.retrying} onPress={onRetry} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: 'center' },
  copy: { gap: spacing.md },
});
