import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useI18n } from '@/i18n/useI18n';
import { colors, radius, spacing } from '@/theme';
import { DreamDraft, draftPreview } from '@/utils/dreamDraft';
import { AppText } from './AppText';
import { Button } from './Button';
import { DangerAction, DialogError, GardenDialog } from './GardenDialog';

interface Props {
  draft: DreamDraft | null;
  discarding: boolean;
  error: string | null;
  onContinue: () => void;
  onNotNow: () => void;
  onDiscard: () => void;
}

/** Offers the stored unfinished dream when Record opens. Backdrop / Android back = Not Now. */
export function DraftRecoveryDialog({ draft, discarding, error, onContinue, onNotNow, onDiscard }: Props) {
  const { t, locale } = useI18n();
  const preview = draft ? draftPreview(draft, 90, locale) : null;
  const notNow = () => { if (!discarding) onNotNow(); };
  return (
    <GardenDialog
      visible={!!draft}
      title={t.dialogs.recoveryTitle}
      description={t.dialogs.recoveryBody}
      onDismiss={notNow}
      dismissLabel={t.dialogs.notNowA11y}
    >
      {preview ? (
        <View style={styles.preview} accessible accessibilityLabel={t.dialogs.recoveryA11y(preview.heading, preview.savedAt, preview.modeLabel)}>
          <AppText variant={preview.isTitle ? 'heading' : 'quote'} color={preview.isTitle ? colors.text : colors.textSecondary} numberOfLines={3}>
            {preview.heading}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>{t.dialogs.lastSaved(preview.savedAt, preview.modeLabel)}</AppText>
        </View>
      ) : null}
      <DialogError message={error} />
      <View style={{ gap: 10 }}>
        <Button label={t.dialogs.continueDream} onPress={onContinue} disabled={discarding} accessibilityHint={t.dialogs.continueHint} />
        <Button label={t.dialogs.notNow} variant="secondary" onPress={notNow} disabled={discarding} />
        <DangerAction label={t.dialogs.discardDraft} hint={t.dialogs.discardDraftHint} onPress={onDiscard} busy={discarding} busyLabel={t.dialogs.discarding} />
      </View>
    </GardenDialog>
  );
}

const styles = StyleSheet.create({
  preview: { gap: 6, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
});
