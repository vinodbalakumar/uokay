import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { createInstallationRefresh } from "./installation-identity-core";

const fileFor = (name: "identity" | "metadata") => new File(Paths.document, "uokay-install-" + name);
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

export async function refreshLocalInstallation(): Promise<void> {
  if (Platform.OS === "android") {
    const release = Platform.constants.Release;
    await refresh({ platform: "android", osDisplay: release || "API " + Platform.Version });
  } else if (Platform.OS === "ios") {
    await refresh({ platform: "ios", osDisplay: String(Platform.Version) });
  }
}
