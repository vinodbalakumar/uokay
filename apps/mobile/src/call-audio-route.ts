/** Choose only an output actually reported by the native RTC SDK. */
export function callAudioOutput(platform: string, outputs: readonly string[], speaker: boolean): string | null {
  const preferred = platform === "ios"
    ? (speaker ? ["force_speaker"] : ["default"])
    : platform === "android"
      ? (speaker ? ["speaker"] : ["bluetooth", "headset", "earpiece"])
      : [];
  return preferred.find(output => outputs.includes(output)) ?? null;
}
/** Waiting audio prefers speaker unless a reported headset is attached. */
export function initialCallAudioOutput(platform:string, outputs:readonly string[], waitingAudio:boolean):string|null {
  if (waitingAudio) {
    // iOS default route is configured to speaker when no wired/Bluetooth device is present.
    // Do not force the loudspeaker over a headset during automatic startup.
    if(platform==="ios") return callAudioOutput(platform,outputs,false);
    if(platform==="android" && outputs.some(output=>output==="headset"||output==="bluetooth")) return callAudioOutput(platform,outputs,false);
    return callAudioOutput(platform,outputs,true) ?? callAudioOutput(platform,outputs,false);
  }
  return callAudioOutput(platform,outputs,false) ?? callAudioOutput(platform,outputs,true);
}
