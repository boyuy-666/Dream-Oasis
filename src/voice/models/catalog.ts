import { VoiceError } from '../errors';

/**
 * Official whisper.cpp model repository on Hugging Face, pinned to one immutable commit.
 * Sizes and SHA-256 values were read from the Hugging Face API at this revision (tree listing
 * `lfs.oid` / `lfs.size`) and confirmed by the pinned download URL's `X-Linked-Size` and
 * `X-Linked-ETag` headers on 2026-11-30. Never change one without the others.
 */
export const WHISPER_MODEL_REPO = 'ggerganov/whisper.cpp';
export const WHISPER_MODEL_REVISION = '5359861c739e955e79d9a303bcbc70fb988958b1';

export type WhisperModelId = 'base-q5_1' | 'small-q5_1';

export interface WhisperModelSpec {
  id: WhisperModelId;
  label: string;
  /** File name in the repository and on the device. */
  fileName: string;
  /** Exact size in bytes. */
  bytes: number;
  /** Lowercase hex SHA-256 of the file. */
  sha256: string;
  /** Multilingual (English + Mandarin); `.en` models are excluded on purpose. */
  multilingual: true;
}

export const WHISPER_MODELS: readonly WhisperModelSpec[] = [
  {
    id: 'base-q5_1',
    label: 'Base (Q5_1)',
    fileName: 'ggml-base-q5_1.bin',
    bytes: 59_707_625,
    sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898',
    multilingual: true,
  },
  {
    id: 'small-q5_1',
    label: 'Small (Q5_1)',
    fileName: 'ggml-small-q5_1.bin',
    bytes: 190_085_487,
    sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
    multilingual: true,
  },
];

/** Default selection in the development-only Voice Lab (Base stays available for diagnostics). */
export const DEFAULT_MODEL_ID: WhisperModelId = 'base-q5_1';

/**
 * The only model the app's voice recording uses: multilingual Whisper Small, Q5_1 (English and
 * Mandarin). Downloaded on demand the first time voice recording is used; never bundled.
 */
export const PRODUCTION_MODEL_ID: WhisperModelId = 'small-q5_1';

/** Download URL pinned to the immutable revision (never `main`). */
export const modelUrl = (spec: WhisperModelSpec) =>
  `https://huggingface.co/${WHISPER_MODEL_REPO}/resolve/${WHISPER_MODEL_REVISION}/${spec.fileName}`;

export function getModelSpec(id: string): WhisperModelSpec {
  const spec = WHISPER_MODELS.find((m) => m.id === id);
  if (!spec) throw new VoiceError('model-unknown', id);
  return spec;
}

/** Structural checks on the catalog (used by tests): returns a list of problems, empty when sound. */
export function catalogProblems(models: readonly WhisperModelSpec[] = WHISPER_MODELS): string[] {
  const problems: string[] = [];
  if (!/^[0-9a-f]{40}$/.test(WHISPER_MODEL_REVISION)) problems.push('revision is not a full commit hash');
  const ids = new Set<string>();
  for (const m of models) {
    if (ids.has(m.id)) problems.push(`duplicate id ${m.id}`);
    ids.add(m.id);
    if (!/^[0-9a-f]{64}$/.test(m.sha256)) problems.push(`${m.id}: sha256 is not 64 lowercase hex characters`);
    if (!Number.isSafeInteger(m.bytes) || m.bytes <= 0) problems.push(`${m.id}: bytes must be a positive integer`);
    if (!/^ggml-[a-z0-9_.-]+\.bin$/.test(m.fileName) || m.fileName.includes('.en')) problems.push(`${m.id}: unexpected file name`);
    if (!modelUrl(m).includes(`/resolve/${WHISPER_MODEL_REVISION}/`)) problems.push(`${m.id}: url not pinned`);
  }
  return problems;
}
