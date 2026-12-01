import React, { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button, Icon, Segmented, TextField } from '@/components/ui';
import { colors, fonts, radius, spacing } from '@/theme';

import { MAX_RECORDING_MS } from '../audio/pcm';
import type { SpeechLanguage } from '../engine/types';
import type { VoiceError } from '../errors';
import type { ModelSetupState } from '../flow/modelSetup';
import type { VoiceFlow, VoiceFlowSnapshot, VoiceView } from '../flow/voiceFlow';
import { requiredFreeBytes } from '../models/modelManager';
import { createVoiceFlow, getModelSetup } from '../runtime';
import { ProcessingGlow, Waveform } from './Waveform';

const MB = (bytes: number) => `${(bytes / 1_000_000).toFixed(bytes >= 10_000_000 ? 0 : 1)} MB`;
const clock = (ms: number) => {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const LANGUAGES = [{ key: 'en' as const, label: 'English' }, { key: 'zh' as const, label: '中文' }];

function Privacy() {
  return (
    <View style={styles.privacy}>
      <Icon name="lock" size={14} color={colors.glow} />
      <AppText variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>
        Transcribed on this iPhone. Your voice and words are never uploaded.
      </AppText>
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

function Heading({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      {body ? <AppText variant="body" color={colors.textSecondary}>{body}</AppText> : null}
    </View>
  );
}

/**
 * Speak a dream: first-use model setup, recording with a live waveform, on-device transcription
 * and an editable review. Mounted only while open; closing it (any way) disposes the flow, which
 * stops the microphone and transcription and frees the model. The dream text is changed only by
 * the parent's `onAddToDream`, which receives each confirmed transcript once.
 */
export function VoiceSheet({ onClose, onAddToDream }: { onClose(): void; onAddToDream(text: string): void }) {
  const insets = useSafeAreaInsets();
  const flowRef = useRef<VoiceFlow | null>(null);
  const [snap, setSnap] = useState<VoiceFlowSnapshot>({ view: { step: 'starting' }, language: 'en', recordingMs: 0 });
  const [freeBytes, setFreeBytes] = useState<number | null>(null);

  useEffect(() => {
    // Created here (not during render) so a remount always gets a fresh flow.
    const flow = createVoiceFlow();
    flowRef.current = flow;
    const unsubscribe = flow.subscribe((s) => {
      setSnap(s);
      if (s.view.step === 'setup') setFreeBytes(getModelSetup().freeBytes());
    });
    flow.open().catch(() => {});
    const sub = AppState.addEventListener('change', (state) => flow.handleAppState(state));
    return () => {
      unsubscribe();
      sub.remove();
      flowRef.current = null;
      flow.dispose().catch(() => {});
    };
  }, []);

  const act = (fn: (flow: VoiceFlow) => unknown) => () => {
    const flow = flowRef.current;
    if (!flow) return;
    const r = fn(flow);
    if (r instanceof Promise) r.catch(() => {});
  };
  const editText = (text: string) => flowRef.current?.setReviewText(text);
  const addToDream = () => {
    const text = flowRef.current?.confirm();
    if (!text) return; // repeated taps: the text is handed out only once
    onAddToDream(text);
    onClose();
  };

  const { view, language } = snap;
  const showLanguage = view.step === 'recording' || view.step === 'mic-error' || view.step === 'review' || view.step === 'no-speech'
    || view.step === 'transcription-error' || (view.step === 'setup' && view.setup.kind === 'ready') || view.step === 'starting';

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
          <AppText variant="label" color={colors.textSecondary}>Speak your dream</AppText>
          <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close voice recording">
            <Icon name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {showLanguage ? (
            <Segmented
              accessibilityLabel="Language you will speak"
              options={LANGUAGES}
              value={language}
              onChange={(l: SpeechLanguage) => flowRef.current?.setLanguage(l)}
            />
          ) : null}
          <Body view={view} snap={snap} freeBytes={freeBytes} act={act} onClose={onClose} onAdd={addToDream} onEdit={editText} />
          <Privacy />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type Act = (fn: (flow: VoiceFlow) => unknown) => () => void;

function Body({ view, snap, freeBytes, act, onClose, onAdd, onEdit }: {
  view: VoiceView; snap: VoiceFlowSnapshot; freeBytes: number | null; act: Act; onClose(): void; onAdd(): void; onEdit(text: string): void;
}) {
  switch (view.step) {
    case 'starting':
      return <Heading title="Getting ready…" body="Checking the voice model on this iPhone." />;
    case 'setup':
      return <Setup setup={view.setup} freeBytes={freeBytes} act={act} onClose={onClose} keptRecording={snap.recordingMs > 0} />;
    case 'recording':
      return <Recording view={view} act={act} />;
    case 'mic-error':
      return <MicError error={view.error} permission={view.permission} act={act} onClose={onClose} />;
    case 'transcribing':
      return (
        <View style={styles.center}>
          <ProcessingGlow />
          <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
            <AppText variant="heading" center>
              {view.phase === 'loading' ? 'Loading the voice model…' : view.phase === 'transcribing' ? 'Transcribing on this iPhone…' : 'Paused'}
            </AppText>
            <AppText variant="small" color={colors.textSecondary} center>
              {view.phase === 'paused'
                ? 'Dream Oasis left the screen, so transcription paused. It continues when you come back.'
                : `Your ${clock(snap.recordingMs)} recording stays on this iPhone. This can take a few seconds.`}
            </AppText>
          </View>
          <Button label="Cancel" variant="secondary" onPress={act((f) => f.cancelTranscription())} />
        </View>
      );
    case 'review':
      return <Review view={view} act={act} onAdd={onAdd} onEdit={onEdit} />;
    case 'no-speech':
      return (
        <View style={styles.block}>
          <Heading title="No words came through" body={view.silent ? 'The recording was very quiet. Try speaking a little closer to the iPhone.' : 'Nothing recognisable was found in the recording.'} />
          <View style={styles.actions}>
            <Button label="Record again" onPress={act((f) => f.recordAgain())} />
            <Button label="Try transcribing again" variant="secondary" onPress={act((f) => f.retry())} />
            <Button label="Discard" variant="quiet" onPress={onClose} />
          </View>
        </View>
      );
    case 'transcription-error': {
      const cancelled = view.error.detail === 'cancelled';
      return (
        <View style={styles.block}>
          <Heading
            title={cancelled ? 'Transcription stopped' : view.needsModel ? 'The voice model needs downloading again' : 'Transcription didn’t work'}
            body={cancelled ? 'Your recording is kept until you close this, so you can try again.' : view.error.message}
          />
          {!cancelled && !view.needsModel ? <AppText variant="caption" color={colors.textMuted}>Your recording is kept until you close this.</AppText> : null}
          <View style={styles.actions}>
            {view.needsModel ? (
              <Button label="Download voice model" onPress={act((f) => f.redownloadModel())} />
            ) : (
              <Button label="Try again" onPress={act((f) => f.retry())} />
            )}
            <Button label="Record again" variant="secondary" onPress={act((f) => f.recordAgain())} />
            <Button label="Discard" variant="quiet" onPress={onClose} />
          </View>
        </View>
      );
    }
    default:
      return null;
  }
}

function Setup({ setup, freeBytes, act, onClose, keptRecording }: { setup: ModelSetupState; freeBytes: number | null; act: Act; onClose(): void; keptRecording: boolean }) {
  const total = getModelSetup().bytes;
  const size = `about ${MB(total)}`;
  switch (setup.kind) {
    case 'checking':
      return <Heading title="Checking the voice model…" />;
    case 'ready':
      return (
        <View style={styles.block}>
          <Heading title="Voice recording is ready" body="Speech recognition now works on this iPhone, even offline." />
          <View style={styles.actions}>
            {keptRecording ? (
              <Button label="Transcribe my recording" onPress={act((f) => f.transcribeKeptRecording())} />
            ) : (
              <Button label="Start recording" onPress={act((f) => f.startRecording())} />
            )}
            <Button label="Not now" variant="quiet" onPress={onClose} />
          </View>
        </View>
      );
    case 'downloading': {
      const pct = setup.totalBytes > 0 ? Math.min(1, setup.bytesWritten / setup.totalBytes) : 0;
      return (
        <View style={styles.block}>
          <Heading title="Downloading the voice model" body="You can close this and keep writing; the download continues while Dream Oasis is open." />
          <View style={{ gap: 8 }} accessible accessibilityRole="progressbar" accessibilityLabel="Voice model download" accessibilityValue={{ min: 0, max: 100, now: Math.floor(pct * 100) }}>
            <View style={styles.track}><View style={[styles.fill, { width: `${pct * 100}%` }]} /></View>
            <AppText variant="caption" color={colors.textSecondary}>{MB(setup.bytesWritten)} of {MB(setup.totalBytes)}</AppText>
          </View>
          <View style={styles.actions}>
            <Button label="Continue writing" variant="secondary" onPress={onClose} />
            <Button label="Cancel download" variant="quiet" onPress={act((f) => f.cancelDownload())} />
          </View>
        </View>
      );
    }
    case 'verifying':
      return (
        <View style={styles.center}>
          <ProcessingGlow size={96} />
          <Heading title="Checking the download…" body="Making sure the voice model arrived complete and unchanged." />
        </View>
      );
    case 'failed': {
      const storage = setup.error.code === 'insufficient-storage';
      return (
        <View style={styles.block}>
          <Heading title="The voice model didn’t download" />
          <Notice tone="warn">{setup.error.message}</Notice>
          {storage ? (
            <AppText variant="caption" color={colors.textSecondary}>
              Needs {MB(requiredFreeBytes(total))} free{freeBytes !== null ? `; ${MB(freeBytes)} available now` : ''}.
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button label="Try again" onPress={act((f) => f.download())} />
            <Button label="Maybe later" variant="quiet" onPress={onClose} />
          </View>
          <AppText variant="caption" color={colors.textMuted}>You can always write your dream by hand.</AppText>
        </View>
      );
    }
    case 'needs-download':
    default: {
      const reason = setup.kind === 'needs-download' ? setup.reason : 'missing';
      return (
        <View style={styles.block}>
          <Heading
            title={reason === 'evicted' ? 'Download the voice model again' : 'Set up voice recording'}
            body="Speak your dream and Dream Oasis writes it down. Speech recognition runs entirely on this iPhone, in English and Mandarin, and works offline after a one-time download."
          />
          {reason === 'evicted' ? <Notice>iOS removed the voice model to free up storage. Downloading it again needs an internet connection.</Notice> : null}
          {reason === 'damaged' ? <Notice>The voice model on this iPhone could not be verified, so it was removed.</Notice> : null}
          <View style={styles.facts}>
            <AppText variant="caption" color={colors.textSecondary}>One-time download · {size}</AppText>
            {freeBytes !== null ? <AppText variant="caption" color={colors.textMuted}>{MB(freeBytes)} free on this iPhone</AppText> : null}
            <AppText variant="caption" color={colors.textMuted}>Wi-Fi recommended. iOS may remove it if storage runs low; you can download it again.</AppText>
          </View>
          <View style={styles.actions}>
            <Button label={`Download · ${MB(total)}`} onPress={act((f) => f.download())} />
            <Button label="Maybe later" variant="quiet" onPress={onClose} />
          </View>
          <AppText variant="caption" color={colors.textMuted}>You can always write your dream by hand.</AppText>
        </View>
      );
    }
  }
}

function Recording({ view, act }: { view: Extract<VoiceView, { step: 'recording' }>; act: Act }) {
  const { rec } = view;
  const live = rec.state === 'recording';
  const status = rec.state === 'requesting-permission' ? 'Waiting for microphone access…'
    : rec.state === 'starting' ? 'Starting the microphone…'
      : rec.state === 'stopping' ? 'Finishing…' : 'Listening';
  const remaining = MAX_RECORDING_MS - rec.elapsedMs;
  return (
    <View style={styles.block}>
      <View style={styles.statusRow} accessibilityLiveRegion="polite">
        <View style={[styles.dot, live && styles.dotLive]} />
        <AppText variant="bodyStrong">{status}</AppText>
      </View>
      <AppText variant="hero" center style={styles.timer} accessibilityLabel={`${Math.floor(rec.elapsedMs / 1000)} seconds recorded`}>
        {clock(live ? rec.elapsedMs : rec.capturedMs)}
      </AppText>
      <Waveform levels={rec.levels} />
      <AppText variant="caption" color={live && remaining <= 10_000 ? colors.danger : colors.textMuted} center>
        {live && remaining <= 10_000 ? `Recording stops in ${Math.ceil(remaining / 1000)} s` : `Up to ${MAX_RECORDING_MS / 1000} seconds`}
      </AppText>
      <View style={styles.actions}>
        <Button label="Finish recording" icon="check" onPress={act((f) => f.finishRecording())} disabled={!live} />
        <Button label="Cancel" variant="quiet" onPress={act((f) => f.cancelRecording())} disabled={rec.state === 'stopping'} />
      </View>
    </View>
  );
}

function MicError({ error, permission, act, onClose }: { error: VoiceError; permission: string | null; act: Act; onClose(): void }) {
  const denied = error.code === 'mic-permission-denied';
  return (
    <View style={styles.block}>
      <Heading title={denied ? 'Microphone access is off' : 'Recording didn’t work'} body={error.message} />
      <View style={styles.actions}>
        {denied && permission === 'blocked' ? (
          <Button label="Open Settings" onPress={() => { Linking.openSettings().catch(() => {}); }} />
        ) : (
          <Button label="Try again" onPress={act((f) => f.startRecording())} />
        )}
        {denied && permission === 'blocked' ? <Button label="Try again" variant="secondary" onPress={act((f) => f.startRecording())} /> : null}
        <Button label="Write by hand instead" variant="quiet" onPress={onClose} />
      </View>
    </View>
  );
}

function Review({ view, act, onAdd, onEdit }: { view: Extract<VoiceView, { step: 'review' }>; act: Act; onAdd(): void; onEdit(text: string): void }) {
  const [adding, setAdding] = useState(false);
  const empty = !view.text.trim();
  return (
    <View style={styles.block}>
      <Heading title="Check your words" body="Edit anything Whisper heard wrong. Nothing is added to your dream until you choose to." />
      {view.possibleHallucination ? (
        <Notice tone="warn">
          {view.silent
            ? 'This recording was very quiet. Speech recognition sometimes invents words from silence, so please check the text.'
            : 'Some of this looks like text speech recognition can invent from background noise. Please check it before adding.'}
        </Notice>
      ) : null}
      <TextField
        label="Transcript"
        hint="Editable"
        multiline
        value={view.text}
        onChangeText={onEdit}
        autoCorrect
      />
      <View style={styles.actions}>
        <Button
          label="Add to dream"
          icon="plus"
          onPress={() => { if (adding) return; setAdding(true); onAdd(); }}
          disabled={empty || adding}
          accessibilityHint="Adds this text after what you have already written"
        />
        <Button label="Record again" variant="secondary" onPress={act((f) => f.recordAgain())} />
        <Button label="Transcribe again" variant="quiet" onPress={act((f) => f.retry())} accessibilityHint="Uses the selected language" />
        <Button label="Discard" variant="quiet" icon="trash" onPress={act((f) => f.discard())} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  close: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, gap: 22, flexGrow: 1 },
  block: { gap: 18 },
  center: { gap: 22, alignItems: 'stretch', paddingTop: spacing.lg },
  actions: { gap: 10 },
  facts: { gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
  notice: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.paperA06, borderWidth: 1, borderColor: colors.border },
  noticeWarn: { backgroundColor: colors.dangerA08, borderColor: colors.dangerA45 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 'auto', paddingTop: spacing.md },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSunk, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.glow },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textMuted },
  dotLive: { backgroundColor: colors.nightBloom },
  timer: { fontVariant: ['tabular-nums'], fontFamily: fonts.display },
});
