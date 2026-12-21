export type SwitchPlatform = "ios" | "android" | string;

export function sessionSwitchPrompt(platform: SwitchPlatform): { title: string; message: string } {
  const device = platform === "ios" ? "this iPhone" : platform === "android" ? "this Android device" : "this device";
  return {
    title: `Switch to ${device}?`,
    message: "This will sign you out on your other device.",
  };
}

export const SESSION_REPLACED_MESSAGE = "Your UOkay account was signed in on another device. You’ve been signed out here.";
