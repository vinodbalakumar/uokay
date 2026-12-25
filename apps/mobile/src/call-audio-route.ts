/** Choose only an output actually reported by the native RTC SDK. */
export function callAudioOutput(platform: string, outputs: readonly string[], speaker: boolean): string | null {
  const preferred = platform === "ios"
    ? (speaker ? ["force_speaker"] : ["default"])
    : platform === "android"
      ? (speaker ? ["speaker"] : ["bluetooth", "headset", "earpiece"])
      : [];
  return preferred.find(output => outputs.includes(output)) ?? null;
}