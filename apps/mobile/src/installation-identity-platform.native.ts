import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { createInstallationRefresh } from "./installation-identity-core";

// Cache is scoped to this install and excluded from iOS device backups. If the OS purges it, restore fails closed.
const fileFor = (name: "identity" | "metadata") => new File(Paths.cache, "uokay-install-" + name);
const refresh = createInstallationRefresh({
  async read(name) {
    const file = fileFor(name);
    return file.exists ? file.text() : null;
  },
  async write(name, value) {
    const file = fileFor(name);
    if (!file.exists) file.create();
    file.write(value);
  },
}, randomUUID);

let currentId: Promise<string> | null = null;

export async function currentInstallationId(): Promise<string> {
  if (!currentId) {
    currentId = (async () => {
      const snapshot = await refresh({ platform: Platform.OS === "ios" ? "ios" : "android", osDisplay: String(Platform.Version) });
      return snapshot.installationId;
    })().catch((error) => { currentId = null; throw error; });
  }
  return currentId;
}

export async function refreshLocalInstallation(): Promise<void> {
  if (Platform.OS === "android") {
    const release = Platform.constants.Release;
    await refresh({ platform: "android", osDisplay: release || "API " + Platform.Version });
  } else if (Platform.OS === "ios") {
    await refresh({ platform: "ios", osDisplay: String(Platform.Version) });
  }
}
