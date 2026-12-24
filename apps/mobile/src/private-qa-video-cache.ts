import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import type { PrivateMediaFile } from "./private-qa-video-download";

/** Only this app-owned cache directory and newly generated exact filename are
 * used. No media library, shared storage, user-selected paths or token-bearing
 * URLs are involved. A cache is excluded from iOS backup by the platform. */
export function createPrivateQaVideoFile(): PrivateMediaFile {
  const directory = new Directory(Paths.cache, "uokay-private-qa-video");
  if (!directory.exists) directory.create();
  const file = new File(directory, `uokay-qa-${randomUUID()}.mp4`);
  if (file.exists) throw new Error("Private video cache name collision");
  file.create({ overwrite: false });
  let released = false;
  let cleanupScheduled = false;
  let retries = 0;
  const release = () => {
    if (released || cleanupScheduled) return;
    try { if (file.exists) file.delete(); released = true; } catch {
      // If the native player is still releasing a handle, retry only this
      // exact generated file for a bounded period, not other cache files.
      if (retries++ < 3) {
        cleanupScheduled = true;
        setTimeout(() => { cleanupScheduled = false; release(); }, 350);
      }
    }
  };
  return {
    uri: file.uri,
    write: bytes => file.write(bytes),
    size: () => file.size,
    sha256: () => file.digest("SHA-256"),
    release,
  };
}
