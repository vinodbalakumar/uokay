export type CameraFacing = "user" | "environment";
export type CameraFlipTrack = {
  kind: string;
  readyState: string;
  enabled: boolean;
  remote?: boolean;
  getSettings(): { facingMode?: unknown };
  getConstraints(): object;
  applyConstraints(constraints: { facingMode: CameraFacing }): Promise<void>;
};

export function currentCameraFacing(track: CameraFlipTrack | undefined): CameraFacing | null {
  if (!track || track.kind !== "video" || track.remote === true || track.readyState !== "live" || !track.enabled ||
      typeof track.getSettings !== "function" || typeof track.getConstraints !== "function" || typeof track.applyConstraints !== "function") return null;
  try {
    const facing = track.getSettings().facingMode;
    return facing === "user" || facing === "environment" ? facing : null;
  } catch { return null; }
}

/** In-place native SDK switch; never starts capture or negotiates a new track.
 * Confirm the current facing after the SDK promise resolves. Caller supplies a
 * fresh privacy check and cleanup callback for background/mute/end races.
 */
export async function flipPublishedCamera(track: CameraFlipTrack | undefined, allowed: () => boolean, pauseUnsafe: () => Promise<void>): Promise<CameraFacing | null> {
  if (!allowed()) return null;
  const facing = currentCameraFacing(track);
  if (!track || !facing) return null;
  const next = facing === "user" ? "environment" : "user";
  const constraints = { ...track.getConstraints(), facingMode: next } as Record<string, unknown> & { facingMode: CameraFacing };
  // A pinned previous device ID conflicts with a facing-mode request.
  delete constraints.deviceId;
  delete constraints.groupId;
  if (!allowed() || !currentCameraFacing(track)) return null;
  try {
    await track.applyConstraints(constraints);
    if (!allowed()) return null;
    const confirmed = currentCameraFacing(track);
    if (confirmed !== next) throw new Error("Camera facing was not confirmed");
    return confirmed;
  } finally {
    if (!allowed()) await pauseUnsafe();
  }
}

/** Some native SDKs type enumeration as unknown; only count actual video inputs. */
export function countCameraInputs(value: unknown): number {
  return Array.isArray(value) ? value.filter(device => Boolean(device && typeof device === "object" && "kind" in device && device.kind === "videoinput")).length : 0;
}