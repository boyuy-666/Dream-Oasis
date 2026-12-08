import { Directory, File, Paths } from 'expo-file-system';

import { isRecordingFileName, RECORDINGS_DIR_NAME, type RecordingFileSystem } from './recordingFiles';

/**
 * `RecordingFileSystem` on Expo SDK 58 `expo-file-system`, rooted at `Paths.cache/voice-recordings`
 * (iOS `Library/Caches/voice-recordings`: excluded from iCloud backup, may be purged by iOS).
 * Only recording file names are accepted, so nothing outside this folder, and nothing in it that
 * is not a recording, can be read, written or deleted.
 */
export function createExpoRecordingFileSystem(): RecordingFileSystem {
  const dir = new Directory(Paths.cache, RECORDINGS_DIR_NAME);
  const file = (name: string) => {
    if (!isRecordingFileName(name)) throw new Error('Refusing a file name that is not a recording');
    return new File(dir, name);
  };

  return {
    ensureDir() {
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    },
    list() {
      if (!dir.exists) return [];
      return dir.list().filter((entry): entry is File => entry instanceof File).map((f) => f.name);
    },
    exists: (name) => file(name).exists,
    size(name) {
      const f = file(name);
      return f.exists ? f.size : null;
    },
    write(name, bytes) {
      file(name).writeSync(bytes);
    },
    read: (name) => file(name).bytesSync(),
    remove(name) {
      const f = file(name);
      if (f.exists) f.delete();
    },
    uri: (name) => file(name).uri,
  };
}
