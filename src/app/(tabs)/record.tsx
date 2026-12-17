import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  AccessibilityInfo, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Switch, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppText, Button, Chip, DraftRecoveryDialog, DraftUnavailableScreen, DreamDatePicker, Icon, MoodSelector, RecordExitDraftDialog, Segmented, TextField,
} from '@/components/ui';
import { MIN_DREAM_LENGTH, SUGGESTED_TAGS } from '@/data/dreamForm';
import { Mood } from '@/data/types';
import { useDreams } from '@/store/DreamsContext';
import { DraftStatus, draftStore, useDreamDraft } from '@/store/useDreamDraft';
import { colors, fonts, gradients, radius, spacing } from '@/theme';
import { DreamValidationError } from '@/utils/dreamCreate';
import { formatDreamDateChip } from '@/utils/dreamDates';
import { captureSaveSnapshot, saveDreamFromDraft } from '@/utils/draftRecovery';
import { DraftFields, pickFields, RecordMode } from '@/utils/dreamDraft';
import { EMPTY_MOODS_ERROR, moodSelectionError } from '@/utils/moodSelection';
import { symbolLabel } from '@/i18n/domain';
import { useI18n } from '@/i18n/useI18n';
import { type MessageRef, useMessageState } from '@/i18n/useMessageState';
import { addDictationToForm } from '@/voice/transcript';
import { VoiceSheet } from '@/voice/ui/VoiceSheet';

const MIN_LENGTH = MIN_DREAM_LENGTH;
/** Words for Latin text; for CJK text each Han character counts (there are no spaces to split on). */
const words = (text: string) => (text.trim().match(/[\u3400-\u9FFF\uF900-\uFAFF]|[^\s\u3400-\u9FFF\uF900-\uFAFF]+/g) || []).length;
/** The mood validation message in the UI language. */
const moodErrorRef = (problem: string): MessageRef => (problem === EMPTY_MOODS_ERROR ? (m) => m.moods.chooseOne : (m) => m.moods.invalid);
const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
/** Height of the gradient above the save bar (it covers the end of the scroll view). */
const SAVE_FADE = 28;

/** Subtle auto-save state next to the "New dream" label. */
function DraftStatusLine({ status }: { status: DraftStatus }) {
  const { t } = useI18n();
  if (status === 'hidden') return null;
  if (status === 'error') {
    return (
      <View style={styles.status} accessibilityLiveRegion="polite" accessibilityLabel={t.record.draftError}>
        <Icon name="alert" size={14} color={colors.danger} />
        <AppText variant="caption" color={colors.danger}>{t.record.draftError}</AppText>
      </View>
    );
  }
  return (
    <View style={styles.status}>
      {status === 'saved' ? <Icon name="check" size={14} color={colors.textMuted} /> : null}
      <AppText variant="caption" color={colors.textMuted}>{status === 'saved' ? t.record.draftSaved : t.record.draftSaving}</AppText>
    </View>
  );
}

export default function RecordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();
  const requestedMode: RecordMode | null = params.mode === 'detailed' || params.mode === 'quick' ? params.mode : null;
  const { addDream, isDraftCommitted } = useDreams();
  const { t, v: vt, locale } = useI18n();

  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved'>('idle');
  const draft = useDreamDraft({ preferredMode: requestedMode ?? 'quick', isDraftCommitted, paused: phase !== 'idle' });
  // Quick and Detailed are two views of this one form; switching views keeps every value.
  const { form, setForm } = draft;
  const set = <K extends keyof DraftFields>(key: K, value: DraftFields[K]) => setForm((f) => ({ ...f, [key]: value }));

  const [error, setError] = useMessageState();
  const [moodError, setMoodError] = useMessageState();
  const [saveError, setSaveError] = useMessageState();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [exitBusy, setExitBusy] = useState<'keeping' | 'discarding' | null>(null);
  const [exitError, setExitError] = useMessageState();
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useMessageState();
  /** Voice sheet (speak the dream). Its transcript is added only after "Add to dream". */
  const [voiceOpen, setVoiceOpen] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const moodY = useRef(0);

  const { onFocus } = draft;
  useFocusEffect(useCallback(() => {
    // Honour "or write a detailed entry" links; a restored draft later keeps its own view.
    if (requestedMode) setForm((f) => (f.mode === requestedMode ? f : { ...f, mode: requestedMode }));
    onFocus();
  }, [requestedMode, setForm, onFocus]));

  const clearMessages = () => {
    setError(null); setMoodError(null); setSaveError(null); setPickerOpen(false);
    setExitOpen(false); setExitBusy(null); setExitError(null); setRecoveryBusy(false); setRecoveryError(null);
  };
  const goToGarden = () => router.navigate('/');

  /** Cancel / Android back: ask before leaving an unfinished dream. */
  const requestExit = () => {
    if (phase !== 'idle') return;
    if (draft.gate === 'editing' && draft.meaningful) { setExitError(null); setExitOpen(true); return; }
    goToGarden();
  };
  const needsPrompt = draft.gate === 'editing' && draft.meaningful;
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase !== 'idle') return true;
      if (!needsPrompt) return false;
      setExitError(null);
      setExitOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [needsPrompt, phase, setExitError]));

  const keepDraftAndExit = async () => {
    if (exitBusy) return;
    setExitBusy('keeping'); setExitError(null);
    try {
      await draft.flush(); // leave only after storage confirmed the draft
    } catch {
      setExitBusy(null);
      setExitError((m) => m.record.keepDraftFailed);
      return;
    }
    clearMessages();
    draft.leave();
    goToGarden();
  };
  const discardAndExit = async () => {
    if (exitBusy) return;
    setExitBusy('discarding'); setExitError(null);
    let result;
    try {
      result = await draft.discardCurrent();
    } catch {
      setExitBusy(null);
      setExitError((m) => m.record.discardFailed); // nothing removed; the form is still here
      return;
    }
    clearMessages();
    // `kept`: another draft is stored. It is not reported as removed; Record shows it instead.
    if (result === 'removed') goToGarden();
  };

  const continueDraft = () => { clearMessages(); draft.continueDraft(); };
  const notNow = () => { clearMessages(); draft.notNow(); goToGarden(); };
  const discardFound = async () => {
    if (recoveryBusy) return;
    setRecoveryBusy(true); setRecoveryError(null);
    try {
      await draft.discardFound(); // `kept`: Record shows whatever the slot holds now
      clearMessages();
    } catch {
      setRecoveryBusy(false);
      setRecoveryError((m) => m.record.recoveryDiscardFailed);
    }
  };

  const addPerson = (raw?: string) => setForm((f) => {
    const v = (raw ?? f.personDraft).trim().replace(/,$/, '').trim();
    return { ...f, people: v && !f.people.includes(v) ? [...f.people, v] : f.people, personDraft: '' };
  });
  const onPersonChange = (v: string) => (v.endsWith(',') ? addPerson(v) : set('personDraft', v));
  const addTag = () => setForm((f) => {
    const v = f.tagDraft.trim();
    if (!v) return { ...f, tagDraft: '' };
    return {
      ...f,
      customTags: !SUGGESTED_TAGS.includes(v) && !f.customTags.includes(v) ? [...f.customTags, v] : f.customTags,
      tags: f.tags.includes(v) ? f.tags : [...f.tags, v],
      tagDraft: '',
    };
  });
  const toggleTag = (t: string) => setForm((f) => ({ ...f, tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] }));

  /** Appends confirmed dictation after what is already written; nothing else in the form changes. */
  const addDictation = (transcript: string) => {
    setForm((f) => addDictationToForm(f, transcript));
    if (addDictationToForm(form, transcript).text.trim().length >= MIN_LENGTH) setError(null);
    AccessibilityInfo.announceForAccessibility(vt.addedAnnouncement);
  };

  const save = async () => {
    if (phase !== 'idle' || draft.gate !== 'editing') return;
    // Both checks run so every problem is shown at once; nothing is created unless both pass.
    const textOk = form.text.trim().length >= MIN_LENGTH;
    if (!textOk) setError((m) => m.record.textError);
    const moodProblem = moodSelectionError(form.moods);
    if (moodProblem) {
      const ref = moodErrorRef(moodProblem);
      setMoodError(ref);
      AccessibilityInfo.announceForAccessibility(ref(t));
      if (textOk) scrollRef.current?.scrollTo({ y: Math.max(0, moodY.current - spacing.lg), animated: true });
    }
    if (!textOk || moodProblem) return;
    // Synchronous: a second tap, a pending auto-save or a background save cannot slip in.
    if (!draft.beginSave()) return;

    // The exact final form (unconfirmed People / Tags committed; Detailed values kept from the
    // Quick view) is captured once; everything below acts on this snapshot only.
    const snapshot = captureSaveSnapshot(form, draft.draftId);
    if (snapshot.fields.personDraft !== form.personDraft || snapshot.fields.tagDraft !== form.tagDraft) setForm(pickFields(snapshot.fields));
    setSaveError(null);
    setPhase('saving');

    // Draft confirmed first, then the dream (reported saved only after storage accepted it: same
    // card, one rarity roll), then the draft is retired and removed (see saveDreamFromDraft).
    const [result] = await Promise.all([saveDreamFromDraft({ drafts: draftStore, addDream }, snapshot), wait(900)]);
    if (result.kind !== 'saved') {
      draft.endSave();
      setPhase('idle');
      // Validation messages from the store are English internals; the form shows its own wording.
      const ref: MessageRef = result.kind === 'draft-not-saved' ? (m) => m.record.saveDraftFailed
        : result.error instanceof DreamValidationError && result.error.message === EMPTY_MOODS_ERROR ? (m) => m.moods.chooseOne
          : (m) => m.record.saveFailed;
      setSaveError(ref);
      AccessibilityInfo.announceForAccessibility(ref(t));
      return; // form and stored draft are kept; retrying cannot duplicate (same draftId)
    }
    // The dream is stored. A draft that could not be removed (`kept` / `failed`) is recognised by
    // its draftId on the next Record visit or restart and is never offered again.
    draft.committed(snapshot.draftId);
    setPhase('saved');
    await wait(450);
    clearMessages();
    draft.leave();
    setPhase('idle');
    router.push(`/reveal/${result.dream.id}`);
  };

  if (draft.gate === 'unavailable' || (draft.gate === 'checking' && draft.problem)) {
    // The stored draft could not be resolved safely: no form, nothing written; Retry or go back.
    return (
      <View style={styles.root}>
        <DraftUnavailableScreen
          reason={draft.problem ?? 'read'}
          retrying={draft.gate === 'checking'}
          onRetry={() => { draft.retry().catch(() => {}); }}
          onBack={() => { clearMessages(); draft.leave(); goToGarden(); }}
        />
      </View>
    );
  }

  if (draft.gate !== 'editing') {
    // Until storage has been checked, no editable form exists that could overwrite a stored draft.
    return (
      <View style={styles.root}>
        <DraftRecoveryDialog
          draft={draft.gate === 'recovery' ? draft.found : null}
          discarding={recoveryBusy}
          error={recoveryError}
          onContinue={continueDraft}
          onNotNow={notNow}
          onDiscard={() => { discardFound().catch(() => {}); }}
        />
      </View>
    );
  }

  const count = words(form.text);
  const textField = (hero: boolean) => (
    <TextField
      label={hero ? t.record.yourDream : t.record.whatHappened}
      hint={t.common.required}
      hero={hero}
      multiline
      value={form.text}
      onChangeText={(v) => { set('text', v); if (error && v.trim().length >= MIN_LENGTH) setError(null); }}
      placeholder={hero ? t.record.heroPlaceholder : t.record.detailPlaceholder}
      error={error}
      footer={
        <View style={styles.meta}>
          <View style={styles.metaActions}>
            <Pressable
              style={({ pressed }) => [styles.speak, pressed && { opacity: 0.8 }]}
              onPress={() => { if (phase === 'idle') setVoiceOpen(true); }}
              disabled={phase !== 'idle'}
              accessibilityRole="button"
              accessibilityLabel={vt.speakA11y}
              accessibilityHint={vt.speakHint}
              hitSlop={4}
            >
              <Icon name="mic" size={15} color={colors.glow} />
              <AppText variant="caption" color={colors.text} style={{ fontFamily: fonts.bodySemibold }} cjkSize={13} cjkWeight="500">{vt.speak}</AppText>
            </Pressable>
            <Pressable style={styles.sample} onPress={() => { setForm((f) => ({ ...f, text: t.record.sampleText, title: f.title || t.record.sampleTitle })); setError(null); }} accessibilityRole="button" hitSlop={4}>
              <Icon name="sparkle" size={14} color={colors.glow} />
              <AppText variant="caption" color={colors.textSecondary} cjkSize={13}>{t.record.useSample}</AppText>
            </Pressable>
          </View>
          <AppText variant="caption" color={colors.textMuted}>{t.record.words(count)}</AppText>
        </View>
      }
    />
  );
  const moodChips = (
    <View onLayout={(e) => { moodY.current = e.nativeEvent.layout.y; }}>
      <MoodSelector
        value={form.moods}
        onChange={(next: Mood[]) => { set('moods', next); if (next.length) setMoodError(null); }}
        error={moodError}
      />
    </View>
  );

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.sm }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.top}>
            <Pressable onPress={requestExit} style={styles.cancel} accessibilityRole="button" hitSlop={8}>
              <Icon name="back" size={20} color={colors.textSecondary} />
              <AppText color={colors.textSecondary} style={{ fontFamily: fonts.bodyMedium }}>{t.record.cancel}</AppText>
            </Pressable>
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => [styles.dateChip, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel={t.record.dateA11y(formatDreamDateChip(form.dreamDate, new Date(), locale))}
              accessibilityHint={t.record.dateHint}
              hitSlop={4}
            >
              <Icon name="calendar" size={16} color={colors.textSecondary} />
              <AppText variant="caption" color={colors.textSecondary}>{formatDreamDateChip(form.dreamDate, new Date(), locale)}</AppText>
            </Pressable>
          </View>

          <View style={{ gap: 6 }}>
            <View style={styles.eyebrow}>
              <AppText variant="label" color={colors.textSecondary}>{t.record.newDream}</AppText>
              <DraftStatusLine status={draft.status} />
            </View>
            <AppText variant="title" cjkSize={24}>{t.record.heading}</AppText>
          </View>

          <Segmented
            accessibilityLabel={t.record.modeA11y}
            options={[{ key: 'quick', label: t.record.quick }, { key: 'detailed', label: t.record.detailed }]}
            value={form.mode}
            onChange={(m: RecordMode) => set('mode', m)}
          />

          {form.mode === 'quick' ? (
            <>
              {textField(true)}
              <TextField label={t.record.title} hint={t.common.optional} value={form.title} onChangeText={(v) => set('title', v)} placeholder={t.record.titleLater} returnKeyType="done" />
              {moodChips}
            </>
          ) : (
            <>
              <TextField label={t.record.title} value={form.title} onChangeText={(v) => set('title', v)} placeholder={t.record.titleExample} returnKeyType="next" />
              {textField(false)}
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <AppText variant="label" color={colors.textSecondary}>{t.record.people}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>{t.record.pressReturn}</AppText>
                </View>
                <View style={styles.tokenField}>
                  {form.people.map((p) => (
                    <Pressable key={p} style={styles.token} onPress={() => set('people', form.people.filter((x) => x !== p))} accessibilityRole="button" accessibilityLabel={t.record.removeA11y(p)}>
                      <AppText variant="caption" color={colors.text}>{p}</AppText>
                      <Icon name="close" size={12} color={colors.textSecondary} />
                    </Pressable>
                  ))}
                  <TextInput
                    value={form.personDraft}
                    onChangeText={onPersonChange}
                    onSubmitEditing={() => addPerson()}
                    submitBehavior="submit"
                    placeholder={t.record.whoWasThere}
                    placeholderTextColor={colors.placeholder}
                    selectionColor={colors.glow}
                    keyboardAppearance="dark"
                    returnKeyType="done"
                    style={styles.tokenInput}
                    accessibilityLabel={t.record.addPersonA11y}
                  />
                  <Pressable onPress={() => addPerson()} style={styles.addBtn} accessibilityRole="button" accessibilityLabel={t.record.addPerson}><Icon name="plus" size={16} color={colors.text} /></Pressable>
                </View>
              </View>
              <TextField label={t.record.place} icon="pin" value={form.place} onChangeText={(v) => set('place', v)} placeholder={t.record.placePlaceholder} returnKeyType="done" />
              {moodChips}
              <View style={styles.field}>
                <AppText variant="label" color={colors.textSecondary}>{t.record.symbolsTags}</AppText>
                <View style={styles.chips}>
                  {/* Built-in tags are stored in English and shown translated; custom tags exactly as typed. */}
                  {[...SUGGESTED_TAGS, ...form.customTags].map((tag) => <Chip key={tag} size="tag" label={symbolLabel(tag, locale)} selected={form.tags.includes(tag)} onPress={() => toggleTag(tag)} />)}
                </View>
                <TextField label={t.record.addYourOwn} icon="tag" value={form.tagDraft} onChangeText={(v) => set('tagDraft', v)} onSubmitEditing={addTag} submitBehavior="submit" placeholder={t.record.tagPlaceholder} returnKeyType="done" />
              </View>
              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <AppText variant="label" color={colors.textSecondary}>{t.record.vividness}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>{t.record.vividnessHint}</AppText>
                </View>
                <View style={styles.scale} accessibilityRole="radiogroup">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => set('vividness', n)} style={[styles.scaleBtn, form.vividness === n && styles.scaleOn]} accessibilityRole="radio" accessibilityState={{ selected: form.vividness === n }} accessibilityLabel={t.record.vividnessA11y(n)}>
                      <AppText variant="small" color={form.vividness === n ? colors.mossNight : colors.textSecondary} style={{ fontFamily: fonts.bodySemibold }}>{n}</AppText>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontFamily: fonts.bodySemibold }}>{t.record.lucid}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>{t.record.lucidHint}</AppText>
                </View>
                <Switch value={form.lucid} onValueChange={(v) => set('lucid', v)} trackColor={{ false: colors.border, true: colors.glow }} ios_backgroundColor={colors.border} accessibilityLabel={t.record.lucid} />
              </View>
            </>
          )}
        </ScrollView>

        <View style={[styles.saveBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <LinearGradient colors={gradients.saveBar} style={styles.saveFade} pointerEvents="none" />
          {saveError ? (
            <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              <Icon name="alert" size={16} color={colors.danger} />
              <AppText variant="caption" color={colors.danger} style={{ flex: 1 }}>{saveError}</AppText>
            </View>
          ) : null}
          <Button
            label={phase === 'saved' ? t.record.savedToJournal : form.mode === 'quick' ? t.record.saveQuick : t.record.saveDetailed}
            icon={phase === 'saved' ? 'check' : undefined}
            onPress={() => { save().catch(() => {}); }}
            loading={phase === 'saving'}
            loadingLabel={t.record.planting}
            accessibilityHint={t.record.saveHint}
          />
          <AppText variant="caption" color={colors.textMuted} center>
            {form.mode === 'quick' ? t.record.footQuick : t.record.footDetailed}
          </AppText>
        </View>
      </KeyboardAvoidingView>
      <DreamDatePicker
        visible={pickerOpen}
        value={form.dreamDate}
        onConfirm={(key) => { setForm((f) => ({ ...f, dreamDate: key, dateTouched: true })); setPickerOpen(false); }}
        onCancel={() => setPickerOpen(false)}
      />
      {voiceOpen ? <VoiceSheet onClose={() => setVoiceOpen(false)} onAddToDream={addDictation} /> : null}
      <RecordExitDraftDialog
        visible={exitOpen}
        busy={exitBusy}
        error={exitError}
        onKeepDraft={() => { keepDraftAndExit().catch(() => {}); }}
        onKeepEditing={() => { setExitOpen(false); setExitError(null); }}
        onDiscard={() => { discardAndExit().catch(() => {}); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  // The save bar's fade overlaps the end of the scroll view: keep the last row (More / expanded
  // moods, or the lucid switch) fully above it and tappable when scrolled to the end.
  content: { paddingHorizontal: spacing.lg, paddingBottom: SAVE_FADE + spacing.lg, gap: 22 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  cancel: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  eyebrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 18 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  field: { gap: 8 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  metaActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 1 },
  speak: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.glowA08, borderWidth: 1, borderColor: colors.glowA32 },
  sample: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  tokenField: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: 8, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
  token: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingLeft: 12, paddingRight: 10, borderRadius: radius.pill, backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  tokenInput: { flex: 1, minWidth: 120, minHeight: 36, paddingHorizontal: 8, fontFamily: fonts.body, fontSize: 16, color: colors.text },
  addBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  scale: { flexDirection: 'row', gap: 6 },
  scaleBtn: { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  scaleOn: { backgroundColor: colors.mothPaper, borderColor: colors.mothPaper },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52 },
  saveBar: { paddingHorizontal: spacing.lg, paddingTop: 10, gap: 8, backgroundColor: colors.bg },
  saveFade: { position: 'absolute', left: 0, right: 0, top: -SAVE_FADE, height: SAVE_FADE },
  errorRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
