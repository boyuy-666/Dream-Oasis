import AsyncStorage from '@react-native-async-storage/async-storage';

import { createExpoAudioCaptureDriver } from './audio/expoAudioCapture';
import { createExpoRecordingFileSystem } from './audio/expoRecordingFileSystem';
import { RecordingStore } from './audio/recordingFiles';
import { RecordingSession, whenMicrophoneFree } from './audio/recordingSession';
import { speechLanguageForLocale } from '../i18n/locale';
import { getAppLocale } from '../i18n/localeStore';
import { serialEngine } from './engine/serialEngine';
import { WhisperEngine } from './engine/whisperEngine';
import type { SpeechEngine } from './engine/types';
import { ModelSetup } from './flow/modelSetup';
import { VoiceFlow } from './flow/voiceFlow';
import { PRODUCTION_MODEL_ID } from './models/catalog';
import { createExpoModelFileSystem } from './models/expoModelFileSystem';
import { ModelManager } from './models/modelManager';

let manager: ModelManager | null = null;
let engine: SpeechEngine | null = null;
let recordings: RecordingStore | null = null;

/** App-wide model manager (created on first use, so importing this touches nothing native). */
export function getModelManager(): ModelManager {
  if (!manager) manager = new ModelManager(createExpoModelFileSystem());
  return manager;
}

/**
 * App-wide speech engine (one loaded model at a time). Every operation — from voice sheets and
 * the Voice Lab alike — runs on one serial queue, so loads, jobs, aborts and releases never overlap.
 */
export function getSpeechEngine(): SpeechEngine {
  if (!engine) engine = serialEngine(new WhisperEngine());
  return engine;
}

/** App-wide temporary recording store (shared so in-use files survive leaving and re-opening the Lab). */
export function getRecordingStore(): RecordingStore {
  if (!recordings) recordings = new RecordingStore(createExpoRecordingFileSystem());
  return recordings;
}

let modelSetup: ModelSetup | null = null;

/** App-wide first-use setup of the production model (a download survives closing the voice sheet). */
export function getModelSetup(): ModelSetup {
  if (!modelSetup) modelSetup = new ModelSetup(getModelManager(), PRODUCTION_MODEL_ID);
  return modelSetup;
}

/** A new production voice flow (Record's microphone button): Small Q5_1, 2 threads, 60 s recordings. */
export function createVoiceFlow(): VoiceFlow {
  return new VoiceFlow({
    setup: getModelSetup(),
    manager: getModelManager(),
    engine: getSpeechEngine(),
    store: getRecordingStore(),
    createSession: () => new RecordingSession(createExpoAudioCaptureDriver()),
    storage: AsyncStorage,
    whenMicrophoneFree,
    modelId: PRODUCTION_MODEL_ID,
    // Speech recognition follows the app language unless a speech language was stored.
    defaultLanguage: () => speechLanguageForLocale(getAppLocale()),
  });
}
