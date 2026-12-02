import React, { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button, Icon, TextField } from '@/components/ui';
import { formatClock, formatStorage } from '@/i18n/format';
import type { AppLocale } from '@/i18n/locale';
import { useAppLocale } from '@/i18n/localeStore';
import { voiceStrings, VoiceStrings } from '@/i18n/voiceStrings';
import { colors, radius, spacing } from '@/theme';

import { MAX_RECORDING_MS } from '../audio/pcm';
import type { VoiceError } from '../errors';
import type { ModelSetupState } from '../flow/modelSetup';
import { VoiceSheetController, VoiceSheetHandlers } from '../flow/sheetBinding';
import type { VoiceFlow, VoiceFlowSnapshot, VoiceView } from '../flow/voiceFlow';
import { requiredFreeBytes } from '../models/modelManager';
import { createVoiceFlow, getModelSetup } from '../runtime';
import { ProcessingGlow, Waveform } from './Waveform';

type Act = (fn: (flow: VoiceFlow) => unknown) => () => void;
interface Ctx { t: VoiceStrings; locale: AppLocale; act: Act; freeBytes: number | null; recordingMs: number }

/**
 * Speak a dream: first-use setup, recording with a live waveform, on-device transcription and an
 * editable review. All text follows the app language (Profile › Language).
 *
 * Dismissal: every way out (Add to dream, Discard, Cancel, ✕, Android back, Maybe later…) asks the
 * flow to close; `bindVoiceSheet` then delivers a confirmed text once and calls `onClose` once.
 * The owner unmounts the sheet, which disposes the flow; native cleanup continues in the
 * background and a reopened sheet waits for it.
 */
export function VoiceSheet(props: VoiceSheetHandlers) {
  const insets = useSafeAreaInsets();
  const locale = useAppLocale();
  const t = voiceStrings(locale);
  const [controller] = useState(() => new VoiceSheetController(createVoiceFlow));
  const handlersRef = useRef<VoiceSheetHandlers>(props);
  const [snap, setSnap] = useState<VoiceFlowSnapshot>({ view: { step: 'starting' }, language: 'en', recordingMs: 0 });
  const [freeBytes, setFreeBytes] = useState<number | null>(null);

  useEffect(() => {
    handlersRef.current = props;
  });

  useEffect(() => {
    // A fresh flow per mount (also after a development remount).
    const unmount = controller.mount(() => handlersRef.current, (s) => {
      setSnap(s);
      if (s.view.step === 'setup') setFreeBytes(getModelSetup().freeBytes());
    });
    const sub = AppState.addEventListener('change', (state) => controller.handleAppState(state));
    return () => {
      sub.remove();
      unmount();
    };
  }, [controller]);

  const act: Act = (fn) => () => controller.run(fn);
  const close = act((f) => f.discard());
  const ctx: Ctx = { t, locale, act, freeBytes, recordingMs: snap.recordingMs };
  const { view } = snap;

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
          <AppText variant="label" color={colors.textSecondary}>{t.sheetTitle}</AppText>
          <Pressable onPress={close} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel={t.closeA11y}>
            <Icon name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <Body view={view} ctx={ctx} close={close} />
          <View style={styles.privacy}>
            <Icon name="lock" size={14} color={colors.glow} />
            <AppText variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>{t.privacy}</AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Heading({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      {body ? <AppText variant="body" color={colors.textSecondary}>{body}</AppText> : null}
    </View>
  );
}

function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: React.ReactNode }) {
  return (
    <View style={[styles.notice, tone === 'warn' && styles.noticeWarn]} accessibilityRole={tone === 'warn' ? 'alert' : undefined}>
      <Icon name="alert" size={16} color={tone === 'warn' ? colors.danger : colors.textSecondary} />
      <AppText variant="caption" color={tone === 'warn' ? colors.danger : colors.textSecondary} style={{ flex: 1 }}>{children}</AppText>
    </View>
  );
}

function Body({ view, ctx, close }: { view: VoiceView; ctx: Ctx; close: () => void }) {
  const { t, act } = ctx;
  const kept = ctx.recordingMs > 0;
  switch (view.step) {
    case 'starting':
      return (
        <View style={styles.center}>
          <ProcessingGlow size={96} />
          <AppText variant="body" color={colors.textSecondary} center accessibilityLiveRegion="polite">{t.starting}</AppText>
        </View>
      );
    case 'busy':
      return (
        <View style={styles.block}>
          <Heading
            title={view.reason === 'cleanup' ? t.busyCleanupTitle : view.reason === 'transcription' ? t.busyTranscriptionTitle : t.busyMicTitle}
            body={view.reason === 'cleanup' ? t.busyCleanupBody : view.reason === 'transcription' ? t.busyTranscriptionBody : t.busyMicBody}
          />
          <View style={styles.actions}>
            <Button label={t.tryAgain} onPress={act((f) => f.retryBusy())} />
            <Button label={t.close} variant="quiet" onPress={close} />
          </View>
        </View>
      );
    case 'setup':
      return <Setup setup={view.setup} ctx={ctx} close={close} />;
    case 'recording':
      return <Recording view={view} ctx={ctx} close={close} />;
    case 'interrupted':
      return (
        <View style={styles.block}>
          <Heading title={t.interruptedTitle} body={t.interruptedBody} />
          <View style={styles.actions}>
            <Button label={t.startRecording} onPress={act((f) => f.startRecording())} />
            {kept ? <Button label={t.usePrevious} variant="secondary" onPress={act((f) => f.transcribeKeptRecording())} /> : null}
            <Button label={t.backToWriting} variant="quiet" onPress={close} />
          </View>
        </View>
      );
    case 'mic-error':
      return <MicError error={view.error} permission={view.permission} ctx={ctx} close={close} />;
    case 'transcribing':
      return (
        <View style={styles.center}>
          <ProcessingGlow />
          <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
            <AppText variant="heading" center>
              {view.phase === 'loading' ? t.preparing : view.phase === 'transcribing' ? t.transcribing : t.paused}
            </AppText>
            <AppText variant="small" color={colors.textSecondary} center>{view.phase === 'paused' ? t.pausedBody : t.workingBody}</AppText>
          </View>
          <Button label={t.cancel} variant="secondary" onPress={act((f) => f.cancelTranscription())} />
        </View>
      );
    case 'review':
      return <Review view={view} ctx={ctx} />;
    case 'no-speech':
      return (
        <View style={styles.block}>
          <Heading title={t.noSpeechTitle} body={view.silent ? t.noSpeechQuiet : t.noSpeechOther} />
          <View style={styles.actions}>
            <Button label={t.recordAgain} onPress={act((f) => f.recordAgain())} />
            <Button label={t.transcribeAgainLong} variant="secondary" onPress={act((f) => f.retry())} />
            <Button label={t.discard} variant="quiet" onPress={close} />
          </View>
        </View>
      );
    case 'transcription-error': {
      const cancelled = view.error.detail === 'cancelled';
      return (
        <View style={styles.block}>
          <Heading
            title={cancelled ? t.stoppedTitle : view.needsModel ? t.needsModelTitle : t.failedTitle}
            body={cancelled ? t.keptBody : t.error(view.error.code)}
          />
          {!cancelled && !view.needsModel ? <AppText variant="caption" color={colors.textMuted}>{t.keptBody}</AppText> : null}
          <View style={styles.actions}>
            {view.needsModel ? (
              <Button label={t.downloadAgain} onPress={act((f) => f.redownloadModel())} />
            ) : (
              <Button label={t.tryAgain} onPress={act((f) => f.retry())} />
            )}
            <Button label={t.recordAgain} variant="secondary" onPress={act((f) => f.recordAgain())} />
            <Button label={t.discard} variant="quiet" onPress={close} />
          </View>
        </View>
      );
    }
    default:
      return null; // closed: the owner is dismissing the sheet
  }
}

function Setup({ setup, ctx, close }: { setup: ModelSetupState; ctx: Ctx; close: () => void }) {
  const { t, act, locale, freeBytes } = ctx;
  const total = getModelSetup().bytes;
  const size = formatStorage(total, locale);
  switch (setup.kind) {
    case 'checking':
      return <Heading title={t.checkingModel} />;
    case 'ready':
      return (
        <View style={styles.block}>
          <Heading title={t.readyTitle} body={t.readyBody} />
          <View style={styles.actions}>
            {ctx.recordingMs > 0 ? (
              <Button label={t.transcribeKept} onPress={act((f) => f.transcribeKeptRecording())} />
            ) : (
              <Button label={t.startRecording} onPress={act((f) => f.startRecording())} />
            )}
            <Button label={t.notNow} variant="quiet" onPress={close} />
          </View>
        </View>
      );
    case 'downloading': {
      const pct = setup.totalBytes > 0 ? Math.min(1, setup.bytesWritten / setup.totalBytes) : 0;
      return (
        <View style={styles.block}>
          <Heading title={t.downloadingTitle} body={t.downloadingBody} />
          <View style={{ gap: 8 }} accessible accessibilityRole="progressbar" accessibilityLabel={t.progressA11y} accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct * 100) }}>
            <View style={styles.track}><View style={[styles.fill, { width: `${pct * 100}%` }]} /></View>
            <AppText variant="caption" color={colors.textSecondary}>{t.progress(formatStorage(setup.bytesWritten, locale), formatStorage(setup.totalBytes, locale))}</AppText>
          </View>
          <View style={styles.actions}>
            <Button label={t.continueWriting} variant="secondary" onPress={close} />
            <Button label={t.cancelDownload} variant="quiet" onPress={act((f) => f.cancelDownload())} />
          </View>
        </View>
      );
    }
    case 'verifying':
      return (
        <View style={styles.center}>
          <ProcessingGlow size={96} />
          <Heading title={t.verifyingTitle} body={t.verifyingBody} />
        </View>
      );
    case 'failed': {
      const storage = setup.error.code === 'insufficient-storage';
      return (
        <View style={styles.block}>
          <Heading title={t.downloadFailedTitle} />
          <Notice tone="warn">{t.error(setup.error.code)}</Notice>
          {storage ? (
            <AppText variant="caption" color={colors.textSecondary}>
              {t.needsSpace(formatStorage(requiredFreeBytes(total), locale), freeBytes !== null ? formatStorage(freeBytes, locale) : null)}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button label={t.tryAgain} onPress={act((f) => f.download())} />
            <Button label={t.maybeLater} variant="quiet" onPress={close} />
          </View>
          <AppText variant="caption" color={colors.textMuted}>{t.handwriting}</AppText>
        </View>
      );
    }
    case 'needs-download':
    default: {
      const reason = setup.kind === 'needs-download' ? setup.reason : 'missing';
      return (
        <View style={styles.block}>
          <Heading title={reason === 'missing' ? t.setupTitle : t.setupTitleAgain} body={t.setupBody} />
          {reason === 'evicted' ? <Notice>{t.setupEvicted}</Notice> : null}
          {reason === 'damaged' ? <Notice>{t.setupDamaged}</Notice> : null}
          <View style={styles.actions}>
            <Button label={t.download(size)} onPress={act((f) => f.download())} />
            <Button label={t.maybeLater} variant="quiet" onPress={close} />
          </View>
          <View style={{ gap: 4 }}>
            <AppText variant="caption" color={colors.textMuted}>{t.setupNote}</AppText>
            {freeBytes !== null ? <AppText variant="caption" color={colors.textMuted}>{t.available(formatStorage(freeBytes, locale))}</AppText> : null}
          </View>
        </View>
      );
    }
  }
}

function Recording({ view, ctx, close }: { view: Extract<VoiceView, { step: 'recording' }>; ctx: Ctx; close: () => void }) {
  const { t, act } = ctx;
  const { rec } = view;
  const live = rec.state === 'recording';
  const status = rec.state === 'requesting-permission' ? t.requestingMic
    : rec.state === 'starting' ? t.startingMic
      : rec.state === 'stopping' ? t.finishing : t.listening;
  const elapsed = live ? rec.elapsedMs : rec.capturedMs;
  const remaining = MAX_RECORDING_MS - rec.elapsedMs;
  const warn = live && remaining <= 10_000;
  return (
    <View style={styles.recorder}>
      <View style={styles.statusRow} accessibilityLiveRegion="polite">
        <View style={[styles.dot, live && styles.dotLive]} />
        <AppText variant="bodyStrong" color={colors.textSecondary}>{status}</AppText>
      </View>
      <View style={styles.stage}>
        <AppText variant="hero" center style={styles.timer} accessibilityLabel={t.timerA11y(Math.floor(elapsed / 1000))}>
          {formatClock(elapsed)}
        </AppText>
        <Waveform levels={rec.levels} capturedMs={rec.capturedMs} label={t.levelA11y} />
        <AppText variant="caption" color={warn ? colors.danger : colors.textMuted} center>
          {warn ? t.stopsIn(Math.ceil(remaining / 1000)) : t.upTo(MAX_RECORDING_MS / 1000)}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} center>{t.autoLanguage}</AppText>
      </View>
      <View style={styles.actions}>
        <Button label={t.finishRecording} icon="check" onPress={act((f) => f.finishRecording())} disabled={!live} />
        <Button label={t.cancel} variant="quiet" onPress={close} />
      </View>
    </View>
  );
}

function MicError({ error, permission, ctx, close }: { error: VoiceError; permission: string | null; ctx: Ctx; close: () => void }) {
  const { t, act } = ctx;
  const denied = error.code === 'mic-permission-denied';
  const blocked = denied && permission === 'blocked';
  return (
    <View style={styles.block}>
      <Heading title={denied ? t.micDeniedTitle : t.micFailedTitle} body={denied ? t.micDeniedBody : t.error(error.code)} />
      <View style={styles.actions}>
        {blocked ? <Button label={t.openSettings} onPress={() => { Linking.openSettings().catch(() => {}); }} /> : null}
        <Button label={t.tryAgain} variant={blocked ? 'secondary' : 'primary'} onPress={act((f) => f.startRecording())} />
        {ctx.recordingMs > 0 ? <Button label={t.usePrevious} variant="secondary" onPress={act((f) => f.transcribeKeptRecording())} /> : null}
        <Button label={t.backToWriting} variant="quiet" onPress={close} />
      </View>
    </View>
  );
}

function Review({ view, ctx }: { view: Extract<VoiceView, { step: 'review' }>; ctx: Ctx }) {
  const { t, act } = ctx;
  const [adding, setAdding] = useState(false);
  const empty = !view.text.trim();
  return (
    <View style={styles.block}>
      <Heading title={t.reviewTitle} body={t.reviewBody} />
      {view.possibleHallucination ? <Notice tone="warn">{view.silent ? t.quietWarning : t.inventedWarning}</Notice> : null}
      <TextField
        label={t.transcriptLabel}
        hint={t.editable}
        multiline
        value={view.text}
        onChangeText={(text) => act((f) => f.setReviewText(text))()}
        autoCorrect
      />
      <View style={styles.actions}>
        <Button
          label={t.addToDream}
          icon="plus"
          onPress={() => {
            if (adding) return;
            setAdding(true);
            act((f) => f.confirm())(); // the flow closes; the sheet binding delivers the text once, then dismisses
          }}
          disabled={empty || adding}
          accessibilityHint={t.addToDreamHint}
        />
        <Button label={t.recordAgain} variant="secondary" onPress={act((f) => f.recordAgain())} />
        <Button label={t.transcribeAgain} variant="quiet" onPress={act((f) => f.retry())} />
        <Button label={t.discard} variant="quiet" icon="trash" onPress={act((f) => f.discard())} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  close: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, gap: 22, flexGrow: 1 },
  block: { gap: 18, paddingTop: spacing.sm },
  center: { gap: 22, alignItems: 'stretch', paddingTop: spacing.lg },
  actions: { gap: 10 },
  notice: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  noticeWarn: { backgroundColor: colors.dangerA08, borderColor: colors.dangerA45 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 'auto', paddingTop: spacing.md },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSunk, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.glow },
  recorder: { flexGrow: 1, justifyContent: 'space-between', gap: spacing.xl, paddingTop: spacing.md },
  stage: { gap: spacing.lg, paddingVertical: spacing.xl },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textMuted },
  dotLive: { backgroundColor: colors.nightBloom },
  timer: { fontVariant: ['tabular-nums'], fontSize: 56, lineHeight: 60 },
});
