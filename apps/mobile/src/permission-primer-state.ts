export const PERMISSION_PRIMER_STORAGE_KEY = "uokay.permission-primer.completed.v1";

type Storage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
};

export async function permissionPrimerWasCompleted(storage: Storage): Promise<boolean> {
  try { return (await storage.getItemAsync(PERMISSION_PRIMER_STORAGE_KEY)) === "complete"; }
  catch { return false; }
}

export async function completePermissionPrimer(storage: Storage): Promise<void> {
  await storage.setItemAsync(PERMISSION_PRIMER_STORAGE_KEY, "complete");
}

export function permissionPrimerOutcome(permission: { granted: boolean; canAskAgain?: boolean } | null | undefined): "granted" | "denied" | "settings_required" | "unavailable" {
  if (!permission) return "unavailable";
  if (permission.granted) return "granted";
  return permission.canAskAgain === false ? "settings_required" : "denied";
}

export function shouldStackPermissionChoices(width: number, fontScale: number): boolean {
  return width <= 360 || fontScale >= 1.3;
}
