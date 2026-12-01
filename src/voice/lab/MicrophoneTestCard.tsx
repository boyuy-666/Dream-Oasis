import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AppText, Button, GlassCard, Icon, Segmented, TextField } from '@/components/ui';
import { colors, fonts, radius, spacing } from '@/theme';

import { createExpoAudioCaptureDriver } from '../audio/expoAudioCapture';
import { MIC_PERMISSION_LABELS } from '../audio/permission';
import { MAX_RECORDING_MS, SILENCE_PEAK_DBFS } from '../audio/pcm';
import { isActiveRecordingState, RecordedAudio, RecordingSession, RecordingSnapshot } from '../audio/recordingSession';
import type { EngineLoadInfo, SpeechLanguage } from '../engine/types';
import { toVoiceError, VoiceError } from '../errors';
import { compareRuns, LAB_TRANSCRIBE_THREADS, ModelRun, RunPhase, runTranscriptions } from '../eval/comparison';
import { scriptMismatchHint } from '../eval/errorRate';
import { getModelSpec, WHISPER_MODELS, WhisperModelId } from '../models/catalog';
import type { ModelStatus } from '../models/modelManager';
import { getModelManager, getRecordingStore, getSpeechEngine } from '../runtime';

const ms = (n: number) => `${Math.round(n).toLocaleString('en-US')} ms`;
const clock = (n: number) => {
  const s = Math.max(0, n) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};
const db = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} dBFS` : '−∞ dBFS');
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

type Work = null | 'transcribe' | 'compare';

const STOP_REASONS: Record<RecordedAudio['stopReason'], string> = {
  user: 'Stopped by you',
  limit: `Stopped automatically at the ${MAX_RECORDING_MS / 1000} s limit`,
  background: 'Stopped because the app left the foreground',
};

const STATE_LABELS: Record<RecordingSnapshot['state'], string> = {
  idle: 'Ready',
  'requesting-permission': 'Asking for microphone access…',
  starting: 'Starting microphone…',
  recording: 'Recording',
  stopping: 'Stopping…',
  recorded: 'Recorded',
  cancelled: 'Cancelled · audio discarded',
  failed: 'Failed',
};

function Row({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' }) {
  const color = tone === 'good' ? colors.glow : tone === 'warn' ? colors.danger : colors.text;
  return (
    <View style={styles.row}>
      <AppText variant="caption" color={colors.textSecondary} style={styles.rowLabel}>{label}</AppText>
      <AppText variant="caption" color={color} style={styles.rowValue} selectable>{value}</AppText>
    </View>
  );
}

function ErrorLine({ error }: { error: VoiceError | null }) {
  if (!error) return null;
  return (
    <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name="alert" size={16} color={colors.danger} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="caption" color={colors.danger}>{error.message}</AppText>
        <AppText variant="caption" color={colors.textMuted} selectable>{error.code}{error.detail ? ` · ${error.detail}` : ''}</AppText>
      </View>
    </View>
  );
}

function modelStatusLabel(s: ModelStatus): { text: string; tone?: 'good' | 'warn' } {
  switch (s.state) {
    case 'ready': return { text: 'Ready on this iPhone', tone: 'good' };
    case 'evicted': return { text: 'Removed by iOS · download it above', tone: 'warn' };
    case 'untrusted': return { text: 'Not verified · verify it above', tone: 'warn' };
    case 'downloading':
    case 'verifying': return { text: 'Downloading above…' };
    default: return { text: 'Not downloaded · download it above', tone: 'warn' };
  }
}

function accelerationText(load: EngineLoadInfo | null): { text: string; tone?: 'good' | 'warn' } {
  if (!load) return { text: 'Unknown' };
  if (load.gpu) return { text: 'Metal GPU (whisper.rn reports the context uses the GPU)', tone: 'good' };
  return { text: `CPU only${load.gpuUnavailableReason ? ` · ${load.gpuUnavailableReason}` : ''}`, tone: 'warn' };
}

function RunResult({ run, audioMs, reference, fallbackLoad }: { run: ModelRun; audioMs: number; reference: string; fallbackLoad: EngineLoadInfo | null }) {
  const label = getModelSpec(run.modelId).label;
  const load = run.load ?? (fallbackLoad?.modelId === run.modelId ? fallbackLoad : null);
  const accel = accelerationText(load);
  return (
    <View style={styles.result}>
      <AppText variant="bodyStrong">{label}</AppText>
      {run.status === 'done' && run.transcription ? (
        <AppText variant="body" selectable>{run.transcription.text || '(no speech recognised)'}</AppText>
      ) : null}
      {run.status === 'cancelled' ? <Row label="Status" value="Stopped before it finished" tone="warn" /> : null}
      <ErrorLine error={run.error} />
      <Row label="Audio duration" value={ms(audioMs)} />
      <Row label="Model load" value={run.load ? ms(run.load.loadMs) : run.status === 'done' ? 'Already loaded (not reloaded)' : '—'} />
      <Row label="Transcription" value={run.transcription ? ms(run.transcription.elapsedMs) : '—'} />
      <Row label="Real-time factor" value={run.realTimeFactor === null ? '—' : `${run.realTimeFactor.toFixed(3)} (transcription ÷ audio)`} />
      <Row label="Threads" value={`${run.threads}`} />
      <Row label="Acceleration" value={accel.text} tone={accel.tone} />
      <Row label="Language" value={run.transcription ? `${run.language} requested · ${run.transcription.language || '?'} reported` : run.language} />
      {run.status === 'done' ? (
        run.score ? (
          <>
            <Row label={run.score.metric} value={`${pct(run.score.rate)} · ${run.score.substitutions} sub, ${run.score.deletions} del, ${run.score.insertions} ins / ${run.score.referenceTokens}`} />
            {run.language === 'zh' && run.transcription && scriptMismatchHint(reference, run.transcription.text) ? (
              <AppText variant="caption" color={colors.danger}>Reference and transcript seem to use different scripts (Simplified vs Traditional); CER counts these as errors.</AppText>
            ) : null}
          </>
        ) : (
          <Row label="Accuracy" value="No reference text · not scored" />
        )
      ) : null}
    </View>
  );
}

/**
 * Microphone Test (development only): record up to 60 s, then transcribe the recording offline
 * with Base or Small, or compare both on the same audio. The audio stays in memory while the
 * Voice Lab is open; a temporary WAV exists only while a transcription runs and is deleted when
 * it ends. Transcripts appear on screen only and are never logged or sent anywhere.
 */
export function MicrophoneTestCard({ locked, loadInfo, onActivity, onLoadInfo }: {
  /** True while the rest of the Voice Lab uses the engine (download, load, benchmark…). */
  locked: boolean;
  /** Model currently loaded by the Voice Lab, if any. */
  loadInfo: EngineLoadInfo | null;
  /** Called with true while this card uses the speech engine (transcription or comparison). */
  onActivity(active: boolean): void;
  onLoadInfo(info: EngineLoadInfo | null): void;
}) {
  const manager = getModelManager();
  const engine = getSpeechEngine();
  const [session] = useState(() => new RecordingSession(createExpoAudioCaptureDriver()));
  const store = getRecordingStore();

  const [snap, setSnap] = useState<RecordingSnapshot>(() => session.snapshot());
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [language, setLanguage] = useState<SpeechLanguage>('en');
  const [modelId, setModelId] = useState<WhisperModelId>('base-q5_1');
  const [modelStatus, setModelStatus] = useState<ModelStatus>(() => manager.status('base-q5_1'));
  const [reference, setReference] = useState('');
  const [work, setWork] = useState<Work>(null);
  const [phase, setPhase] = useState<string | null>(null);
  const [runs, setRuns] = useState<ModelRun[]>([]);
  const [runAudioMs, setRunAudioMs] = useState(0);
  const [runReference, setRunReference] = useState('');
  const [error, setError] = useState<VoiceError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** Recording files currently in Paths.cache/voice-recordings (should be 0 except during a transcription). */
  const [tempFiles, setTempFiles] = useState<number | null>(null);
  const jobRef = useRef<{ cancel(): Promise<void> } | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const unsubscribe = session.subscribe((s) => {
      setSnap(s);
      if (s.state === 'recorded' && s.result) {
        setAudio(s.result);
        // Keep one copy of the audio (here); the session goes back to idle.
        queueMicrotask(() => session.discard());
      }
    });
    // Leftovers from a crash or force-quit during an earlier transcription.
    Promise.resolve().then(() => {
      const removed = store.cleanup();
      if (!aliveRef.current) return;
      if (removed > 0) setNote(`Removed ${removed} leftover temporary recording${removed === 1 ? '' : 's'}.`);
      setTempFiles(store.list().length);
    }).catch(() => {});
    session.refreshPermission().catch(() => {});
    const sub = AppState.addEventListener('change', (next) => {
      session.handleAppState(next);
      if (next === 'active') session.refreshPermission().catch(() => {});
    });
    return () => {
      aliveRef.current = false;
      unsubscribe();
      sub.remove();
      const job = jobRef.current;
      jobRef.current = null;
      // Leaving the Voice Lab: stop the microphone and any transcription. A file still being read
      // by whisper.rn stays in use and is deleted by `run` once the native job has settled;
      // everything else is deleted now.
      session.dispose().catch(() => {});
      job?.cancel().catch(() => {});
      try { store.cleanup(); } catch { /* nothing to delete */ }
    };
  }, [session, store]);

  const recordingActive = isActiveRecordingState(snap.state);
  const busy = work !== null;

  const selectModel = (id: WhisperModelId) => {
    if (busy) return;
    setModelId(id);
    setModelStatus(manager.status(id));
  };

  const startRecording = async () => {
    setAudio(null);
    setRuns([]);
    setError(null);
    setNote(null);
    await session.start();
  };

  const discardRecording = () => {
    setAudio(null);
    setRuns([]);
    setError(null);
    setNote('Recording discarded from memory.');
    session.discard();
  };

  const run = async (modelIds: WhisperModelId[], kind: Exclude<Work, null>) => {
    if (!audio || busy) return;
    setWork(kind);
    onActivity(true);
    setRuns([]);
    setError(null);
    setNote(null);
    setRunAudioMs(audio.durationMs);
    setRunReference(reference);
    let fileName: string | null = null;
    try {
      const saved = store.save(audio.pcm, audio.format);
      fileName = saved.name;
      setTempFiles(store.list().length);
      const job = runTranscriptions(
        { engine, prepareModel: async (id) => manager.prepareForLoad(id) },
        {
          audioUri: saved.uri,
          audioDurationMs: saved.info.durationMs,
          language,
          threads: LAB_TRANSCRIBE_THREADS,
          useGpu: true,
          modelIds,
          reference: reference.trim() || undefined,
          reuseLoaded: kind === 'transcribe',
          releaseAfter: kind === 'compare',
        },
        {
          onPhase: (id, p: RunPhase) => {
            if (!aliveRef.current) return;
            const label = getModelSpec(id).label;
            setPhase(p === 'releasing' ? 'Releasing the previous model…' : p === 'preparing' ? `Checking ${label} on disk…` : p === 'loading' ? `Loading ${label}…` : `Transcribing with ${label}…`);
          },
          onRun: (r) => {
            if (!aliveRef.current) return;
            setRuns((list) => [...list, r]);
            if (r.load) onLoadInfo(r.load);
          },
        },
      );
      jobRef.current = job;
      await job.promise;
      if (aliveRef.current && kind === 'compare') onLoadInfo(null);
    } catch (e) {
      if (aliveRef.current) setError(toVoiceError(e, 'transcription-failed'));
    } finally {
      jobRef.current = null;
      let deleted = false;
      // Reached only after the native transcription promise has settled (finished, stopped or failed),
      // so whisper.rn is no longer reading the file.
      if (fileName) {
        try { deleted = store.release(fileName); } catch { /* removed as an orphan on the next visit */ }
      }
      if (aliveRef.current) {
        if (fileName) setNote(deleted ? 'Temporary WAV deleted after transcription.' : 'Temporary WAV could not be deleted now; it is removed when you leave the Voice Lab.');
        setTempFiles(store.list().length);
        setPhase(null);
        setWork(null);
        setModelStatus(manager.status(modelId));
        onActivity(false);
      }
    }
  };

  const stopWork = () => { jobRef.current?.cancel().catch(() => {}); };

  const permissionLabel = snap.permission ? MIC_PERMISSION_LABELS[snap.permission] : 'Unknown';
  const meterPct = Math.round(snap.meter * 100);
  const comparison = runs.length === 2 ? compareRuns(runs[0], runs[1]) : null;
  const modelLabel = modelStatusLabel(modelStatus);
  const canTranscribe = !!audio && !busy && !recordingActive && !locked;

  return (
    <GlassCard>
      <AppText variant="label" color={colors.textSecondary}>Microphone test</AppText>
      <AppText variant="caption" color={colors.textMuted}>
        Record up to {MAX_RECORDING_MS / 1000} s, then transcribe offline. Audio stays on this iPhone, in memory while the Voice Lab is open; a temporary WAV exists only during transcription.
      </AppText>

      <Segmented
        accessibilityLabel="Recording language"
        options={[{ key: 'en', label: 'English' }, { key: 'zh', label: '中文' }]}
        value={language}
        onChange={(l) => { if (!busy) setLanguage(l); }}
      />
      <Segmented
        accessibilityLabel="Model for transcription"
        options={WHISPER_MODELS.map((m) => ({ key: m.id, label: m.label }))}
        value={modelId}
        onChange={selectModel}
      />
      <Row label="Model" value={modelLabel.text} tone={modelLabel.tone} />
      <Row label="Microphone" value={permissionLabel} tone={snap.permission === 'granted' ? 'good' : snap.permission === 'denied' || snap.permission === 'blocked' ? 'warn' : undefined} />
      <Row label="Threads" value={`${LAB_TRANSCRIBE_THREADS} (initial test setting, not a proven optimum)`} />
      <Row label="Temporary WAV files" value={tempFiles === null ? '…' : `${tempFiles} in app cache`} />

      <View style={styles.recorder}>
        <View style={styles.recorderTop}>
          <AppText variant="bodyStrong" accessibilityLiveRegion="polite">{audio && !recordingActive ? 'Recorded' : STATE_LABELS[snap.state]}</AppText>
          <AppText variant="bodyStrong" style={styles.timer} accessibilityLabel={`Elapsed ${Math.round(snap.elapsedMs / 1000)} seconds`}>
            {clock(snap.state === 'recording' ? snap.elapsedMs : audio ? audio.durationMs : 0)} / {clock(MAX_RECORDING_MS)}
          </AppText>
        </View>
        <View style={styles.meterTrack} accessible accessibilityRole="progressbar" accessibilityLabel="Input level" accessibilityValue={{ min: 0, max: 100, now: meterPct }}>
          <View style={[styles.meterFill, { width: `${meterPct}%` }]} />
        </View>
        <AppText variant="caption" color={colors.textMuted}>
          {snap.state === 'recording' ? `Input level · peak ${db(snap.peakDbfs)} (diagnostic, not calibrated)` : 'Input level appears while recording'}
        </AppText>
      </View>

      <ErrorLine error={snap.state === 'failed' ? snap.error : null} />

      <View style={styles.actions}>
        {snap.state === 'recording' ? (
          <>
            <Button label="Stop recording" onPress={() => { session.stop('user').catch(() => {}); }} />
            <Button label="Cancel" variant="secondary" onPress={() => { session.cancel().catch(() => {}); }} />
          </>
        ) : recordingActive ? (
          <Button label="Cancel" variant="secondary" onPress={() => { session.cancel().catch(() => {}); }} disabled={snap.state === 'stopping'} />
        ) : (
          <Button label={audio ? 'Record again' : 'Start recording'} variant={audio ? 'secondary' : 'primary'} onPress={() => { startRecording().catch(() => {}); }} disabled={busy} />
        )}
      </View>

      {audio && !recordingActive ? (
        <View style={styles.result}>
          <Row label="Duration (samples)" value={ms(audio.durationMs)} />
          <Row label="Wall clock" value={ms(audio.wallClockMs)} />
          <Row label="Format" value={`${audio.format.sampleRate.toLocaleString('en-US')} Hz · ${audio.format.channels === 1 ? 'mono' : `${audio.format.channels} ch`} · 16-bit PCM (checked on every buffer)`} />
          <Row label="Level" value={`peak ${db(audio.level.peakDbfs)} · RMS ${db(audio.level.rmsDbfs)}`} tone={audio.silent ? 'warn' : undefined} />
          <Row label="Buffers" value={`${audio.chunks}`} />
          <AppText variant="caption" color={colors.textSecondary}>{STOP_REASONS[audio.stopReason]}.</AppText>
          {audio.silent ? (
            <AppText variant="caption" color={colors.danger}>
              No speech detected (peak below {SILENCE_PEAK_DBFS} dBFS). Whisper may invent text from silence; transcribe anyway only to test that.
            </AppText>
          ) : null}
        </View>
      ) : null}

      <TextField
        label="Reference text (optional)"
        hint={language === 'zh' ? 'scored as CER' : 'scored as WER'}
        value={reference}
        onChangeText={setReference}
        placeholder={language === 'zh' ? '输入你读的原文，用于计算字错误率' : 'Type exactly what you read aloud'}
        multiline
        editable={!busy}
        autoCorrect={false}
        autoCapitalize="none"
      />

      <ErrorLine error={error} />
      {phase ? <AppText variant="caption" color={colors.textSecondary} accessibilityLiveRegion="polite">{phase}</AppText> : null}

      <View style={styles.actions}>
        {busy ? (
          <Button label={work === 'compare' ? 'Stop comparison' : 'Stop transcription'} variant="secondary" onPress={stopWork} />
        ) : (
          <>
            <Button label={`Transcribe with ${getModelSpec(modelId).label}`} onPress={() => { run([modelId], 'transcribe').catch(() => {}); }} disabled={!canTranscribe} />
            <Button label="Compare Base and Small" variant="secondary" onPress={() => { run(['base-q5_1', 'small-q5_1'], 'compare').catch(() => {}); }} disabled={!canTranscribe} />
            {runs.length ? <Button label="Clear result" variant="quiet" onPress={() => { setRuns([]); setError(null); setNote(null); }} /> : null}
            {audio && !recordingActive ? <Button label="Discard recording" variant="quiet" icon="trash" onPress={discardRecording} /> : null}
          </>
        )}
      </View>
      {note ? <AppText variant="caption" color={colors.textSecondary}>{note}</AppText> : null}

      {runs.map((r) => <RunResult key={r.modelId} run={r} audioMs={runAudioMs} reference={runReference} fallbackLoad={loadInfo} />)}

      {comparison ? (
        <View style={styles.result}>
          <AppText variant="label" color={colors.textSecondary}>Comparison · same recording, language and threads</AppText>
          <Row label="Faster" value={comparison.fasterModel ? `${getModelSpec(comparison.fasterModel).label} · ${comparison.speedRatio?.toFixed(2)}× quicker transcription` : '—'} />
          <Row label="More accurate" value={comparison.moreAccurateModel ? getModelSpec(comparison.moreAccurateModel).label : runs.every((r) => r.score) ? 'Same score' : 'Needs reference text'} />
          <AppText variant="caption" color={colors.textMuted}>One recording is not enough to choose the default model; repeat with the test scripts in both languages.</AppText>
        </View>
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  rowLabel: { flexShrink: 0 },
  rowValue: { flex: 1, textAlign: 'right', fontFamily: fonts.bodyMedium },
  actions: { gap: 10, marginTop: spacing.xs },
  recorder: { gap: 8, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
  recorderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  timer: { fontVariant: ['tabular-nums'] },
  meterTrack: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  meterFill: { height: 8, borderRadius: radius.pill, backgroundColor: colors.glow },
  result: { gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
  error: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
