import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/useI18n';
import { colors, spacing } from '@/theme';
import type { DraftUnavailableReason } from '@/utils/draftRecovery';
import { AppText } from './AppText';
import { Button } from './Button';
import { Screen } from './Screen';

interface Props {
  reason: DraftUnavailableReason;
  /** A Retry is running. */
  retrying: boolean;
  onRetry: () => void;
  onBack: () => void;
}

/**
 * Shown on Record (only) when the stored unfinished dream could not be resolved safely. No form
 * is shown and nothing is written while it is visible; the rest of the app keeps working.
 */
export function DraftUnavailableScreen({ reason, retrying, onRetry, onBack }: Props) {
  const { t } = useI18n();
  const m = t.draftStorage;
  const body = reason === 'backup' ? m.backupBody : reason === 'cleanup' ? m.cleanupBody : m.readBody;
  return (
    <Screen scroll={false} contentStyle={styles.center}>
      <View style={styles.copy}>
        <AppText variant="heading" center accessibilityRole="header">{reason === 'cleanup' ? m.cleanupTitle : m.title}</AppText>
        <AppText variant="body" color={colors.textSecondary} center>{body}</AppText>
      </View>
      <View style={styles.actions}>
        <Button label={m.retry} loading={retrying} loadingLabel={m.retrying} onPress={onRetry} />
        <Button label={m.back} variant="secondary" onPress={onBack} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: 'center' },
  copy: { gap: spacing.md },
  actions: { gap: 10 },
});
