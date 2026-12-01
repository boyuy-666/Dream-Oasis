import { Directory, File, Paths } from 'expo-file-system';

import { isSafeModelFileName, type ModelFileSystem } from './modelManager';

/** Dedicated models folder inside the app cache: `Library/Caches/voice-models`. */
export const MODELS_DIR_NAME = 'voice-models';

/**
 * `ModelFileSystem` on Expo SDK 58 `expo-file-system`, rooted at `Paths.cache/voice-models`.
 *
 * Storage policy: iOS excludes `Library/Caches` from iCloud backup, so models are never backed
 * up; in exchange iOS may delete them (or the manifest, or the whole folder) when the device is
 * low on storage. The manager treats every read as fresh and reports a purged model as
 * `evicted` so it can be downloaded again.
 *
 * Every operation is confined to this one folder: names are plain file names (no separators or
 * `..`), and nothing here can clear the rest of the cache or any user data.
 *
 * Downloads run in a foreground session, so a transfer never continues (or lands) after the app
 * is gone; an interrupted download leaves at most a `.part` file, which the manager discards.
 */
export function createExpoModelFileSystem(): ModelFileSystem {
  const dir = new Directory(Paths.cache, MODELS_DIR_NAME);
  const file = (name: string) => {
    if (!isSafeModelFileName(name)) throw new Error(`Refusing unsafe model file name: ${name}`);
    return new File(dir, name);
  };
  const ensureDir = () => {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  };

  return {
    ensureDir,
    exists: (name) => file(name).exists,
    size(name) {
      const f = file(name);
      return f.exists ? f.size : null;
    },
    remove(name) {
      const f = file(name);
      if (f.exists) f.delete();
    },
    async rename(from, to) {
      await file(from).move(file(to), { overwrite: true });
    },
    sha256: (name) => file(name).digest('SHA-256'),
    readText(name) {
      const f = file(name);
      return f.exists ? f.textSync() : null;
    },
    writeText(name, text) {
      ensureDir(); // the folder may have been purged since the last write
      file(name).writeSync(text);
    },
    availableBytes: () => Paths.availableDiskSpace,
    uri: (name) => file(name).uri,
    download(url, name, onProgress) {
      ensureDir();
      const task = File.createDownloadTask(url, file(name), {
        sessionType: 'foreground',
        onProgress: ({ bytesWritten, totalBytes }) => onProgress(bytesWritten, totalBytes),
      });
      const promise = task.downloadAsync().then((result) => {
        if (!result) throw new Error('Download paused before completion');
      }).finally(() => {
        try { task.release(); } catch { /* already released */ }
      });
      return { promise, cancel: () => task.cancel() };
    },
  };
}
