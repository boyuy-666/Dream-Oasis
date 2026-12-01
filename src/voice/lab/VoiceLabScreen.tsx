import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Chip, GlassCard, Icon, Screen, Segmented } from '@/components/ui';
import { colors, fonts, radius, spacing } from '@/theme';

import type { BenchmarkResult, EngineLoadInfo, SpeechLanguage, TranscriptionResult } from '../engine/types';
import { toVoiceError, VoiceError } from '../errors';
import { modelUrl, WHISPER_MODEL_REPO, WHISPER_MODEL_REVISION, WHISPER_MODELS, WhisperModelId, getModelSpec } from '../models/catalog';
import type { ModelStatus } from '../models/modelManager';
import { getModelManager, getSpeechEngine } from '../runtime';
import { MicrophoneTestCard } from './MicrophoneTestCard';
import { LAB_SAMPLES, prepareLocalSample } from './samples';

const MiB = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MiB`;
const ms = (n: number) => `${Math.round(n).toLocaleString('en-US')} ms`;
const short = (hash: string) => `${hash.slice(0, 12)}…${hash.slice(-8)}`;
const THREADS = [2, 4, 6, 8] as const;

type Busy = null | 'download' | 'verify' | 'delete' | 'load' | 'release' | 'bench' | 'sample' | 'transcribe';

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

function statusText(s: ModelStatus): { text: string; tone?: 'good' | 'warn' } {
  switch (s.state) {
    case 'ready': return { text: 'Ready · size and SHA-256 verified', tone: 'good' };
    case 'downloading': return { text: `Downloading · ${Math.floor((s.bytesWritten / Math.max(1, s.totalBytes)) * 100)}%` };
    case 'verifying': return { text: 'Verifying size and SHA-256…' };
    case 'untrusted': return { text: `Not trusted (${s.reason}) · verify or download again`, tone: 'warn' };
    case 'evicted': return { text: 'Removed by iOS to free space · download again', tone: 'warn' };
    default: return { text: 'Not downloaded' };
  }
}

/**
 * Development-only diagnostics for the on-device speech engine. Every number shown here is
 * measured on this device; nothing is simulated. Speech text is shown on screen only, never logged.
 */
export function VoiceLabScreen() {
  const router = useRouter();
  const manager = getModelManager();
  const engine = getSpeechEngine();

  const [modelId, setModelId] = useState<WhisperModelId>('base-q5_1');
  const [status, setStatus] = useState<ModelStatus>(() => manager.status('base-q5_1'));
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [modelError, setModelError] = useState<VoiceError | null>(null);
  const [engineError, setEngineError] = useState<VoiceError | null>(null);
  const [loadInfo, setLoadInfo] = useState<EngineLoadInfo | null>(null);
  const [threads, setThreads] = useState<(typeof THREADS)[number]>(4);
  const [benches, setBenches] = useState<BenchmarkResult[]>([]);
  const [benchError, setBenchError] = useState<VoiceError | null>(null);
  const [sampleId, setSampleId] = useState(LAB_SAMPLES[0].id);
  const [language, setLanguage] = useState<SpeechLanguage>('en');
  const [result, setResult] = useState<TranscriptionResult | null>(null);
  const [transcribeError, setTranscribeError] = useState<VoiceError | null>(null);
  /** True while the Microphone Test uses the engine; the rest of the lab waits. */
  const [micWork, setMicWork] = useState(false);
  const downloadRef = useRef<{ cancel(): void } | null>(null);
  const stopRef = useRef<(() => Promise<void>) | null>(null);
  const lastPercent = useRef(-1);
  const modelIdRef = useRef<WhisperModelId>('base-q5_1');

  const available = engine.isAvailable();
  const spec = getModelSpec(modelId);
  const sample = LAB_SAMPLES.find((s) => s.id === sampleId) ?? LAB_SAMPLES[0];

  const refresh = (id: WhisperModelId = modelId) => {
    try {
      setStatus(manager.status(id));
      setFreeBytes(manager.availableBytes());
    } catch (e) {
      setModelError(toVoiceError(e, 'storage-error'));
    }
  };

  // On open: discard partial files from interrupted downloads, then read the real state from disk.
  // When the app returns to the foreground, re-read it (iOS may have purged the cache meanwhile).
  // On leave: stop any running work and free the model's memory.
  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      const notes: string[] = [];
      for (const m of WHISPER_MODELS) {
        const r = manager.reconcile(m.id);
        if (r.removedPartial) notes.push(`removed an interrupted partial download of ${m.label}`);
        if (r.droppedStaleRecord) notes.push(`${m.label} was removed by iOS to free space`);
      }
      if (notes.length) setNote(`On open: ${notes.join('; ')}.`);
      refresh('base-q5_1');
    }).catch((e: unknown) => setModelError(toVoiceError(e, 'storage-error')));
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && alive) setStatus((prev) => (prev.state === 'downloading' || prev.state === 'verifying' ? prev : manager.status(modelIdRef.current)));
    });
    return () => {
      alive = false;
      sub.remove();
      downloadRef.current?.cancel();
      stopRef.current?.().catch(() => {});
      engine.release().catch(() => {});
    };
    // Runs once per visit; the manager and engine are app-wide singletons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectModel = (id: WhisperModelId) => {
    if (busy || micWork) return;
    modelIdRef.current = id;
    setModelId(id);
    setModelError(null);
    setNote(null);
    refresh(id);
  };

  const download = async () => {
    setBusy('download'); setModelError(null); setNote(null); lastPercent.current = -1;
    try {
      const job = manager.download(modelId, (s) => {
        if (s.state === 'downloading') {
          const pct = Math.floor((s.bytesWritten / Math.max(1, s.totalBytes)) * 100);
          if (pct === lastPercent.current) return; // at most ~100 updates per download
          lastPercent.current = pct;
        }
        setStatus(s);
      });
      downloadRef.current = job;
      const ready = await job.promise;
      setStatus(ready);
      setNote(`Verified ${spec.fileName}: ${ready.bytes.toLocaleString('en-US')} bytes, SHA-256 matches.`);
    } catch (e) {
      setModelError(toVoiceError(e, 'download-failed'));
    } finally {
      downloadRef.current = null;
      setBusy(null);
      refresh();
    }
  };

  const verify = async () => {
    setBusy('verify'); setModelError(null); setNote(null);
    const started = Date.now();
    try {
      await manager.verify(modelId);
      setNote(`Integrity re-checked in ${ms(Date.now() - started)}: SHA-256 matches.`);
    } catch (e) {
      setModelError(toVoiceError(e, 'storage-error'));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const remove = async () => {
    setBusy('delete'); setModelError(null); setNote(null);
    try {
      if (engine.loadedModelId() === modelId) {
        await engine.release();
        setLoadInfo(null);
      }
      manager.remove(modelId);
      setNote(`${spec.fileName} deleted from this device.`);
    } catch (e) {
      setModelError(toVoiceError(e, 'storage-error'));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const load = async () => {
    setBusy('load'); setEngineError(null); setResult(null);
    try {
      // Re-checked on disk before every initialization: the cache may have been purged.
      const uri = manager.prepareForLoad(modelId);
      setLoadInfo(await engine.load({ modelId, modelUri: uri, useGpu: true }));
      setBenches([]);
    } catch (e) {
      setLoadInfo(null);
      const now = manager.status(modelId);
      // A file purged between the check and the load surfaces as an init failure: say what happened.
      setEngineError(now.state === 'evicted' || now.state === 'not-downloaded' ? new VoiceError('model-evicted', modelId) : toVoiceError(e, 'engine-init-failed'));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const release = async () => {
    setBusy('release'); setEngineError(null);
    try {
      await engine.release();
      setLoadInfo(null);
    } catch (e) {
      setEngineError(toVoiceError(e, 'engine-busy'));
    } finally {
      setBusy(null);
    }
  };

  const bench = async () => {
    setBusy('bench'); setBenchError(null);
    try {
      const r = await engine.bench(threads);
      setBenches((list) => [r, ...list].slice(0, 8));
    } catch (e) {
      setBenchError(toVoiceError(e, 'benchmark-failed'));
    } finally {
      setBusy(null);
    }
  };

  const transcribe = async () => {
    setBusy('sample'); setTranscribeError(null); setResult(null);
    try {
      const uri = await prepareLocalSample(sample);
      setBusy('transcribe');
      const job = engine.transcribeFile(uri, { language });
      stopRef.current = job.stop;
      setResult(await job.promise);
    } catch (e) {
      setTranscribeError(toVoiceError(e, 'transcription-failed'));
    } finally {
      stopRef.current = null;
      setBusy(null);
    }
  };

  const stop = () => { stopRef.current?.().catch(() => {}); };

  const locked = !!busy || micWork;
  const st = statusText(status);
  const loadedHere = loadInfo !== null;
  const progress = status.state === 'downloading' ? status.bytesWritten / Math.max(1, status.totalBytes) : null;

  return (
    <Screen>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} style={styles.back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}>
        <Icon name="back" size={20} color={colors.textSecondary} />
        <AppText color={colors.textSecondary} style={{ fontFamily: fonts.bodyMedium }}>Profile</AppText>
      </Pressable>
      <View style={{ gap: 6 }}>
        <AppText variant="label" color={colors.textSecondary}>Development only</AppText>
        <AppText variant="title" accessibilityRole="header">Voice Lab</AppText>
        <AppText variant="small" color={colors.textSecondary}>
          On-device Whisper diagnostics. Every figure here is measured on this iPhone. Not included in release builds.
        </AppText>
      </View>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>Engine</AppText>
        <Row label="Native engine" value={available ? `${engine.name} available` : 'Not in this build (use the development build)'} tone={available ? 'good' : 'warn'} />
        <Row label="whisper.cpp" value={engine.version ?? 'unknown'} />
        <Row label="Loaded model" value={loadInfo ? getModelSpec(loadInfo.modelId).label : 'None'} />
        <Row
          label="Metal GPU"
          value={loadInfo ? (loadInfo.gpu ? 'In use' : `Not used${loadInfo.gpuUnavailableReason ? ` · ${loadInfo.gpuUnavailableReason}` : ''}`) : 'Requested · reported after loading'}
          tone={loadInfo ? (loadInfo.gpu ? 'good' : 'warn') : undefined}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>Model</AppText>
        <Segmented
          accessibilityLabel="Model"
          options={WHISPER_MODELS.map((m) => ({ key: m.id, label: m.label }))}
          value={modelId}
          onChange={selectModel}
        />
        <Row label="Status" value={st.text} tone={st.tone} />
        <Row label="Exact size" value={`${spec.bytes.toLocaleString('en-US')} bytes (${MiB(spec.bytes)})`} />
        <Row label="SHA-256" value={short(spec.sha256)} />
        <Row label="Source" value={`${WHISPER_MODEL_REPO} @ ${WHISPER_MODEL_REVISION.slice(0, 10)}`} />
        <Row label="Free space" value={freeBytes === null ? '…' : MiB(freeBytes)} />
        <Row label="Stored in" value="App cache · not backed up to iCloud" />
        <AppText variant="caption" color={colors.textMuted}>iOS may remove cached models when storage is low. The model is then downloaded again (needs internet); recording dreams by hand always works.</AppText>
        {progress !== null && status.state === 'downloading' ? (
          <View style={{ gap: 6 }} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.floor(progress * 100) }}>
            <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, progress * 100)}%` }]} /></View>
            <AppText variant="caption" color={colors.textSecondary}>{MiB(status.bytesWritten)} of {MiB(status.totalBytes)}</AppText>
          </View>
        ) : null}
        {note ? <AppText variant="caption" color={colors.textSecondary}>{note}</AppText> : null}
        <ErrorLine error={modelError} />
        <View style={styles.actions}>
          {busy === 'download' ? (
            <Button label="Cancel download" variant="secondary" onPress={() => downloadRef.current?.cancel()} />
          ) : status.state === 'ready' ? (
            <>
              <Button label="Verify integrity" variant="secondary" onPress={() => { verify().catch(() => {}); }} disabled={locked} loading={busy === 'verify'} loadingLabel="Hashing…" />
              <Button label="Delete model" variant="quiet" icon="trash" onPress={() => { remove().catch(() => {}); }} disabled={locked} />
            </>
          ) : (
            <>
              <Button label={`Download ${MiB(spec.bytes)}`} onPress={() => { download().catch(() => {}); }} disabled={locked} />
              {status.state === 'untrusted' && status.reason === 'unverified' ? (
                <Button label="Verify existing file" variant="secondary" onPress={() => { verify().catch(() => {}); }} disabled={locked} loading={busy === 'verify'} loadingLabel="Hashing…" />
              ) : null}
            </>
          )}
        </View>
        <AppText variant="caption" color={colors.textMuted} selectable>{modelUrl(spec)}</AppText>
      </GlassCard>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>Load</AppText>
        <Row label="Load time" value={loadInfo ? ms(loadInfo.loadMs) : '—'} />
        <ErrorLine error={engineError} />
        <View style={styles.actions}>
          <Button label={loadedHere && engine.loadedModelId() === modelId ? 'Reload with Metal' : 'Load model with Metal'} onPress={() => { load().catch(() => {}); }} disabled={locked || status.state !== 'ready' || !available} loading={busy === 'load'} loadingLabel="Loading model…" />
          <Button label="Release model" variant="secondary" onPress={() => { release().catch(() => {}); }} disabled={locked || !loadedHere} loading={busy === 'release'} />
        </View>
      </GlassCard>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>Benchmark (whisper.cpp bench)</AppText>
        <View style={styles.chips}>
          {THREADS.map((n) => <Chip key={n} label={`${n} threads`} selected={threads === n} onPress={() => setThreads(n)} />)}
        </View>
        <ErrorLine error={benchError} />
        <Button label="Run benchmark" variant="secondary" onPress={() => { bench().catch(() => {}); }} disabled={locked || !loadedHere} loading={busy === 'bench'} loadingLabel="Benchmarking…" />
        {benches.map((b, i) => (
          <View key={`${i}-${b.threads}`} style={styles.result}>
            <AppText variant="caption" color={colors.text}>{b.threads} threads · encode {ms(b.encodeMs)} · decode {ms(b.decodeMs)}</AppText>
            <AppText variant="caption" color={colors.textSecondary}>batch {ms(b.batchMs)} · prompt {ms(b.promptMs)}</AppText>
            <AppText variant="caption" color={colors.textMuted} selectable>{b.config}</AppText>
          </View>
        ))}
      </GlassCard>

      <GlassCard>
        <AppText variant="label" color={colors.textSecondary}>Offline transcription</AppText>
        <View style={styles.chips}>
          {LAB_SAMPLES.map((s) => <Chip key={s.id} label={s.label} selected={sampleId === s.id} onPress={() => { setSampleId(s.id); setLanguage(s.language); }} />)}
        </View>
        <AppText variant="caption" color={colors.textMuted}>No Mandarin sample is bundled yet: one with a clear licence is still needed.</AppText>
        <Segmented
          accessibilityLabel="Transcription language"
          options={[{ key: 'en', label: 'English' }, { key: 'zh', label: '中文' }]}
          value={language}
          onChange={setLanguage}
        />
        <ErrorLine error={transcribeError} />
        <View style={styles.actions}>
          {busy === 'transcribe' ? (
            <Button label="Stop" variant="secondary" onPress={stop} />
          ) : (
            <Button label="Transcribe sample" onPress={() => { transcribe().catch(() => {}); }} disabled={locked || !loadedHere} loading={busy === 'sample'} loadingLabel="Preparing sample…" />
          )}
        </View>
        {result ? (
          <View style={styles.result}>
            <AppText variant="body" selectable>{result.text || '(no speech recognised)'}</AppText>
            <Row label="Elapsed" value={ms(result.elapsedMs)} />
            <Row label="Real-time factor" value={`${(result.elapsedMs / (sample.durationSec * 1000)).toFixed(2)}× (${sample.durationSec} s audio)`} />
            <Row label="Language" value={result.language || language} />
            <Row label="Threads" value="whisper.rn default (as in the Milestone 1 measurements)" />
            <Row label="Segments" value={String(result.segments.length)} />
            {result.aborted ? <Row label="Stopped" value="Stopped before the end" tone="warn" /> : null}
          </View>
        ) : null}
      </GlassCard>

      <MicrophoneTestCard locked={!!busy} loadInfo={loadInfo} onActivity={setMicWork} onLoadInfo={setLoadInfo} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  rowLabel: { flexShrink: 0 },
  rowValue: { flex: 1, textAlign: 'right', fontFamily: fonts.bodyMedium },
  actions: { gap: 10, marginTop: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSunk, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.glow },
  result: { gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSunk, borderWidth: 1, borderColor: colors.border },
  error: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
});
