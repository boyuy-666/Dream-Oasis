import { createExpoRecordingFileSystem } from './audio/expoRecordingFileSystem';
import { RecordingStore } from './audio/recordingFiles';
import { WhisperEngine } from './engine/whisperEngine';
import type { SpeechEngine } from './engine/types';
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

/** App-wide speech engine (one loaded model at a time). */
export function getSpeechEngine(): SpeechEngine {
  if (!engine) engine = new WhisperEngine();
  return engine;
}

/** App-wide temporary recording store (shared so in-use files survive leaving and re-opening the Lab). */
export function getRecordingStore(): RecordingStore {
  if (!recordings) recordings = new RecordingStore(createExpoRecordingFileSystem());
  return recordings;
}
