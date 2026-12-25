export type NativePermissionSnapshot = { granted: boolean; canAskAgain?: boolean; status?: string };

// Background/startup checks may use an existing grant, but never cause an OS prompt.
// Denied or restricted permissions remain a device-settings choice, not repeated prompts.
export function shouldRequestContextualPermission(permission: NativePermissionSnapshot, explicitAction: boolean, foreground: boolean): boolean {
  return explicitAction && foreground && permission.granted === false
    && permission.status === "undetermined" && permission.canAskAgain === true;
}
