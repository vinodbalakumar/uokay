export type InstallationSessionDecision = "bind-current-install" | "restore" | "clear";

export function installationSessionDecision(storedInstallationId: string | null, currentInstallationId: string): InstallationSessionDecision {
  if (!storedInstallationId) return "bind-current-install";
  return storedInstallationId === currentInstallationId ? "restore" : "clear";
}
