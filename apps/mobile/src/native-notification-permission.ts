export type NativeNotificationPermissionDecision = "ready" | "request" | "blocked";

export function nativeNotificationPermissionDecision(input: { granted: boolean; canAskAgain: boolean; promptedOnThisInstall: boolean }): NativeNotificationPermissionDecision {
  if (input.granted) return "ready";
  return input.canAskAgain && !input.promptedOnThisInstall ? "request" : "blocked";
}
