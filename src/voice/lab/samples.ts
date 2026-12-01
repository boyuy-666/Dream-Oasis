import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'react-native';

import type { SpeechLanguage } from '../engine/types';
import { toVoiceError, VoiceError } from '../errors';

/** A known audio clip with a fixed checksum, so lab transcriptions are reproducible. */
export interface LabSample {
  id: string;
  label: string;
  language: SpeechLanguage;
  durationSec: number;
  bytes: number;
  sha256: string;
  asset: number;
}

// Development-only module: imported only by the Voice Lab, which release builds never bundle.
export const LAB_SAMPLES: readonly LabSample[] = [
  {
    id: 'jfk-en',
    label: 'JFK inaugural address · English · 11 s',
    language: 'en',
    durationSec: 11,
    bytes: 352_078,
    sha256: '59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e',
    asset: require('../../../assets/voice-lab/jfk-en.wav') as number,
  },
];

/**
 * Copies a bundled sample to a local file (`Caches/voice-lab`) and checks its SHA-256, then
 * returns that file's URI. In a development build the asset is served by Metro, so this is the
 * only step that uses the network; transcription then reads the local file.
 */
export async function prepareLocalSample(sample: LabSample): Promise<string> {
  try {
    const dir = new Directory(Paths.cache, 'voice-lab');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const dest = new File(dir, `${sample.id}.wav`);
    const valid = async () => dest.exists && dest.size === sample.bytes && (await dest.digest('SHA-256')) === sample.sha256;
    if (await valid()) return dest.uri;

    const source = Image.resolveAssetSource(sample.asset)?.uri;
    if (!source) throw new VoiceError('sample-unavailable', 'asset has no uri');
    if (source.startsWith('file://')) {
      await new File(source).copy(dest, { overwrite: true });
    } else {
      await File.downloadFileAsync(source, dest, { idempotent: true });
    }
    if (!(await valid())) {
      if (dest.exists) dest.delete();
      throw new VoiceError('sample-unavailable', 'sample checksum mismatch');
    }
    return dest.uri;
  } catch (e) {
    throw toVoiceError(e, 'sample-unavailable');
  }
}
