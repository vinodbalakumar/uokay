export type RtpDirection = "inbound" | "outbound";
export type RtpKind = "audio" | "video";
type StatsRow = Record<string, unknown>;
type StatsReport = { forEach: (callback: (row: StatsRow) => void) => void };

/** Private build opt-in AND exact private QA media origin, default deny. */
export function rtcQaStatsEnabled(flag: string | undefined, serverUrl: string): boolean {
  if (flag !== "true") return false;
  try {
    const url = new URL(serverUrl);
    return url.protocol === "wss:" && url.hostname === "rtc-qa.vinodbalakumar.com" && !url.username && !url.password;
  } catch { return false; }
}

/** Strict aggregate allowlist. Missing data is null (not falsely zero). */
export function summarizeRtpStats(report: StatsReport | undefined, direction: RtpDirection, kind: RtpKind) {
  const sums: { packets: number | null; bytes: number | null; frames: number | null } = { packets: null, bytes: null, frames: null };
  const packetKey = direction === "outbound" ? "packetsSent" : "packetsReceived";
  const byteKey = direction === "outbound" ? "bytesSent" : "bytesReceived";
  const frameKey = direction === "outbound" ? "framesEncoded" : "framesDecoded";
  report?.forEach(row => {
    if (row.type !== direction + "-rtp" || (row.kind ?? row.mediaType) !== kind) return;
    const add = (key: keyof typeof sums, value: unknown) => {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) sums[key] = (sums[key] ?? 0) + value;
    };
    add("packets", row[packetKey]);
    add("bytes", row[byteKey]);
    if (kind === "video") add("frames", row[frameKey]);
  });
  return sums;
}
