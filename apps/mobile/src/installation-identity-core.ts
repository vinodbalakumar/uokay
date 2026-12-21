export type InstallationMetadata = { platform: "android" | "ios"; osDisplay: string };
export type InstallationSnapshot = { installationId: string; metadata: InstallationMetadata };
export interface InstallationStorage {
  read(name: "identity" | "metadata"): Promise<string | null>;
  write(name: "identity" | "metadata", value: string): Promise<void>;
}
const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function createInstallationRefresh(storage: InstallationStorage, randomUuid: () => string) {
  let tail = Promise.resolve();
  return (metadata: InstallationMetadata): Promise<InstallationSnapshot> => {
    const next = tail.then(async () => {
      let installationId = await storage.read("identity");
      if (!installationId || !uuidV4.test(installationId)) {
        installationId = randomUuid();
        if (!uuidV4.test(installationId)) throw new Error("Installation UUID generation failed");
        await storage.write("identity", installationId);
      }
      const serialized = JSON.stringify(metadata);
      if (await storage.read("metadata") !== serialized) await storage.write("metadata", serialized);
      return { installationId, metadata };
    });
    tail = next.then(() => undefined, () => undefined);
    return next;
  };
}
