import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardBack, CardFlip, DreamCard } from '@/components/card';
import { AppText, Button, Chip, DeleteDreamDialog, Icon, RarityTag } from '@/components/ui';
import { rarityLabel, symbolLabel } from '@/i18n/domain';
import { useI18n } from '@/i18n/useI18n';
import { useMessageState } from '@/i18n/useMessageState';
import { useDreams } from '@/store/DreamsContext';
import { colors, fonts, radius, spacing } from '@/theme';
import { fmtFullDate, fmtTime, isValidTimestamp } from '@/utils/dates';
import { formatDreamDay, formatKeyLong } from '@/utils/dreamDates';
import { padNo, toDreamViews } from '@/utils/dreamView';

const CARD_W = 252;

/** Card detail, presented as an iOS sheet from the collection. */
export default function CardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dreams, deleteDream } = useDreams();
  const { t, locale } = useI18n();
  const dream = useMemo(() => toDreamViews(dreams, locale).find((d) => d.id === id), [dreams, id, locale]);
  const [faceUp, setFaceUp] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePhase, setDeletePhase] = useState<'idle' | 'deleting' | 'deleted'>('idle');
  const [deleteError, setDeleteError] = useMessageState();
  const deletingRef = useRef(false);

  const confirmDelete = async () => {
    if (!dream || deletingRef.current) return; // no overlapping deletions
    deletingRef.current = true;
    setDeletePhase('deleting');
    setDeleteError(null);
    try {
      await deleteDream(dream.id); // resolves only after storage accepted the deletion
      setDeletePhase('deleted');
      setDeleteOpen(false);
      // Close this sheet and return to where it was opened (Collection or Calendar);
      // opened directly, fall back to Collection.
      if (router.canGoBack()) router.back();
      else router.replace('/collection');
    } catch {
      setDeletePhase('idle');
      setDeleteError((m) => m.detail.deleteFailed);
    } finally {
      deletingRef.current = false;
    }
  };

  if (!dream) {
    // Deleted just now: stay blank while the sheet closes instead of flashing "Card not found".
    if (deletePhase !== 'idle') return <View style={styles.root} />;
    return (
      <View style={[styles.root, styles.center]}>
        <AppText variant="title" center>{t.detail.notFound}</AppText>
        <Button label={t.common.close} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const d = dream.details;
  // Card symbols and the user's tags, de-duplicated on their stored values; built-in ones are
  // translated, the user's own tags are shown exactly as saved.
  const symbols = [...dream.symbolKeys, ...(d?.tags ?? []).filter((tag) => !dream.symbolKeys.includes(tag))].map((s) => symbolLabel(s, locale));
  const rarity = rarityLabel(dream.rarity, locale);
  const facts: [string, string][] = [
    [t.card.element, dream.element],
    [t.detail.people, d?.people?.length ? d.people.join(', ') : t.detail.justYou],
    [t.detail.place, d?.place || t.detail.notNoted],
    ...(d?.vividness ? [[t.detail.vividness, t.detail.vividnessValue(d.vividness)] as [string, string]] : []),
    ...(d?.lucid !== undefined ? [[t.detail.lucid, d.lucid ? t.common.yes : t.common.no] as [string, string]] : []),
  ];
  const share = () => Share.share({ message: `${dream.title}\n\n${dream.text}\n\n${dream.reflection}\n\n${t.detail.shareFooter(padNo(dream.no))}` }).catch(() => {});
  const emotionsLabel = dream.emotions.length > 1 ? t.card.emotions : t.card.emotion;

  return (
    <View style={styles.root}>
      <View style={styles.grabber} />
      <View style={styles.bar}>
        <AppText variant="label" color={colors.textSecondary}>{t.card.no(padNo(dream.no))} · {rarity}</AppText>
        <View style={styles.barActions}>
          <Pressable onPress={() => router.push(`/edit/${dream.id}`)} style={styles.edit} accessibilityRole="button" accessibilityLabel={t.detail.editA11y} hitSlop={6}>
            <Icon name="pen" size={16} color={colors.text} />
            <AppText variant="small" style={{ fontFamily: fonts.bodySemibold }}>{t.common.edit}</AppText>
          </Pressable>
          <Pressable onPress={() => router.back()} style={styles.close} accessibilityRole="button" accessibilityLabel={t.common.close} hitSlop={6}>
            <Icon name="close" size={20} color={colors.text} />
          </Pressable>
        </View>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + spacing.xl }]} showsVerticalScrollIndicator={false}>
        <View style={styles.cardWrap}>
          <CardFlip width={CARD_W} flipped={faceUp} front={<DreamCard dream={dream} width={CARD_W} />} back={<CardBack width={CARD_W} />} duration={800} />
        </View>
        <Pressable onPress={() => setFaceUp(!faceUp)} style={styles.turn} accessibilityRole="button">
          <Icon name="turn" size={16} color={colors.textSecondary} />
          <AppText variant="caption" color={colors.textSecondary}>{t.detail.turnOver}</AppText>
        </Pressable>

        <View style={{ gap: 6 }}>
          <AppText variant="title">{dream.title}</AppText>
          <AppText variant="small" accessibilityLabel={t.detail.dreamedOnA11y(formatDreamDay(dream.dreamDate, locale, formatKeyLong))}>
            <AppText variant="small" color={colors.textSecondary}>{t.detail.dreamedOn}</AppText>{formatDreamDay(dream.dreamDate, locale, formatKeyLong)}
          </AppText>
          <View style={styles.metaRow}>
            <AppText variant="caption" color={colors.textMuted}>{isValidTimestamp(dream.createdAt) ? t.detail.recorded(fmtFullDate(dream.createdAt, locale), fmtTime(dream.createdAt, locale)) : t.detail.recordedUnknown}</AppText>
            <RarityTag rarity={dream.rarity} />
          </View>
        </View>

        <View style={styles.block}>
          <AppText variant="label" color={colors.textSecondary}>{t.detail.theDream}</AppText>
          <AppText style={styles.dreamText} cjkRole="paragraph">{dream.text}</AppText>
        </View>
        <View style={styles.block}>
          <AppText variant="label" color={colors.textSecondary}>{t.detail.reflection}</AppText>
          <AppText variant="quote" color={colors.textSecondary}>{dream.reflection}</AppText>
        </View>
        <View style={styles.block}>
          <AppText variant="label" color={colors.textSecondary}>{t.detail.symbols}</AppText>
          <View style={styles.chips}>{symbols.map((s) => <Chip key={s} size="tag" label={s} marker={false} />)}</View>
        </View>
        <View
          style={styles.block}
          accessible
          accessibilityLabel={t.detail.emotionsA11y(emotionsLabel, dream.emotions.map((e, i) => (i === 0 && dream.emotions.length > 1 ? `${e}${t.detail.primarySuffix}` : e)).join(', '))}
        >
          <AppText variant="label" color={colors.textMuted}>{emotionsLabel}</AppText>
          <View style={styles.emotionRow}>
            {dream.emotions.map((e, i) => (
              <View key={e} style={styles.emotionItem}>
                {i > 0 ? <AppText variant="small" color={colors.textMuted}>·</AppText> : null}
                <AppText variant="small" color={i === 0 ? colors.text : colors.textSecondary} style={i === 0 ? { fontFamily: fonts.bodySemibold } : undefined}>{e}</AppText>
                {i === 0 && dream.emotions.length > 1 ? <View style={styles.primaryTag}><AppText style={styles.primaryText}>{t.detail.primary}</AppText></View> : null}
              </View>
            ))}
          </View>
        </View>
        <View style={[styles.block, styles.facts]}>
          {facts.map(([k, v]) => (
            <View key={k} style={styles.fact}>
              <AppText variant="label" color={colors.textMuted}>{k}</AppText>
              <AppText variant="small">{v}</AppText>
            </View>
          ))}
        </View>
        <Button label={t.detail.share} icon="share" variant="secondary" onPress={share} />

        <View style={styles.dangerZone}>
          <Pressable
            onPress={() => { setDeleteError(null); setDeleteOpen(true); }}
            style={({ pressed }) => [styles.deleteAction, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t.detail.delete}
            accessibilityHint={t.detail.deleteHint}
          >
            <Icon name="trash" size={18} color={colors.danger} />
            <AppText style={styles.deleteText}>{t.detail.delete}</AppText>
          </Pressable>
        </View>
      </ScrollView>
      <DeleteDreamDialog
        visible={deleteOpen}
        deleting={deletePhase === 'deleting'}
        error={deleteError}
        onKeep={() => { setDeleteOpen(false); setDeleteError(null); }}
        onDelete={() => { confirmDelete().catch(() => {}); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: colors.fernStrong, marginTop: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.md, paddingTop: 8, paddingBottom: 4 },
  barActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  body: { paddingHorizontal: spacing.lg, paddingTop: 8, gap: 22 },
  cardWrap: { alignItems: 'center', marginTop: 6 },
  turn: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, marginTop: -6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  block: { gap: 10, paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dreamText: { fontFamily: fonts.display, fontSize: 20, lineHeight: 29, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 0, rowGap: 14 },
  fact: { width: '50%', gap: 3, paddingRight: 12 },
  emotionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 6 },
  emotionItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primaryTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.glowA32 },
  primaryText: { fontFamily: fonts.bodySemibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.4, color: colors.glow },
  dangerZone: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, alignItems: 'center' },
  deleteAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: spacing.md },
  deleteText: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.danger },
});
