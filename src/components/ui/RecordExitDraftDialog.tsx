import React from 'react';
import { View } from 'react-native';

import { useI18n } from '@/i18n/useI18n';
import { Button } from './Button';
import { DangerAction, DialogError, GardenDialog } from './GardenDialog';

interface Props {
  visible: boolean;
  /** Which choice is being written to storage; the others are disabled meanwhile. */
  busy: 'keeping' | 'discarding' | null;
  error: string | null;
  onKeepDraft: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

/** Shown when leaving Record with an unfinished dream. Backdrop / Android back = Keep Editing. */
export function RecordExitDraftDialog({ visible, busy, error, onKeepDraft, onKeepEditing, onDiscard }: Props) {
  const { t } = useI18n();
  const keepEditing = () => { if (!busy) onKeepEditing(); };
  return (
    <GardenDialog
      visible={visible}
      title={t.dialogs.leaveTitle}
      description={t.dialogs.leaveBody}
      onDismiss={keepEditing}
      dismissLabel={t.dialogs.keepEditingA11y}
    >
      <DialogError message={error} />
      <View style={{ gap: 10 }}>
        <Button label={t.dialogs.keepDraftExit} onPress={onKeepDraft} loading={busy === 'keeping'} loadingLabel={t.dialogs.savingDraft} disabled={busy === 'discarding'} accessibilityHint={t.dialogs.keepDraftHint} />
        <Button label={t.dialogs.keepEditing} variant="secondary" onPress={keepEditing} disabled={!!busy} />
        <DangerAction label={t.dialogs.discardDraft} hint={t.dialogs.discardDraftHint} onPress={onDiscard} busy={busy === 'discarding'} busyLabel={t.dialogs.discarding} disabled={busy === 'keeping'} />
      </View>
    </GardenDialog>
  );
}
