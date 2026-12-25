// Static evidence validation only. Never deploys, resolves DNS, opens ports, or enables RTC.
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";

export const RTC_HOST = "rtc-qa.vinodbalakumar.com";
export const TURN_HOST = "turn-qa.vinodbalakumar.com";
export const IMAGE = "livekit/livekit-server@sha256:b0d5e14b41154c43a4b0128f58f82be2aa2ed1eaddbc4bb9aec2913b4fc23df2";

export function isPublicIpv4(value) {
  if (typeof value !== "string" || isIP(value) !== 4) return false;
  const [a,b,c] = value.split(".").map(Number);
  // Fail closed on private, shared, loopback, link-local, special-use,
  // benchmarking, documentation, multicast and reserved IPv4.
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

const same = (values, ip) => Array.isArray(values) && values.length === 1 && values[0] === ip;
const exactTrue = value => value === true;

export function validateEvidence(v, now = Date.now()) {
  const errors = [];
  const require = (condition, label) => { if (!condition) errors.push(label); };
  const proof = v && typeof v === "object" ? v : {};
  const ip = proof.publicIpv4;
  require(proof.mode === "PRIVATE_QA_PAIR_ONLY", "mode must be PRIVATE_QA_PAIR_ONLY");
  require(typeof proof.ownerApprovalRef === "string" && proof.ownerApprovalRef.trim().length >= 8, "explicit owner host/network approval reference missing");
  require(proof.hostApproved === true && proof.hostIsIsolatedVps === true, "owner-approved isolated public VPS required");
  require(isPublicIpv4(ip), "approved globally routable IPv4 required; no LAN/CGNAT");
  require(proof.rtcHostname === RTC_HOST && proof.turnHostname === TURN_HOST, "exact QA hostnames required");
  require(proof.image === IMAGE, "reviewed exact LiveKit image digest required");
  require(proof.dnsOnly === true && same(proof.dns?.rtcA, ip) && same(proof.dns?.turnA, ip), "DNS-only exact A record evidence required");
  require(Array.isArray(proof.dns?.rtcAAAA) && proof.dns.rtcAAAA.length === 0 &&
    Array.isArray(proof.dns?.turnAAAA) && proof.dns.turnAAAA.length === 0, "IPv6 not in this starter scope; remove or review AAAA separately");
  const checks = [
    ["trustedRtcTls","RTC certificate chain/hostname validation"],
    ["trustedTurnTls","TURN certificate chain/hostname validation"],
    ["acmeRenewalReady","automatic trusted certificate renewal"],
    ["iceUdpVerified","independent native UDP ICE path"],
    ["turnUdpVerified","authenticated TURN/UDP relay"],
    ["turnTlsVerified","authenticated TURN/TLS relay"],
    ["explicitRoomsOnlyVerified","missing/unauthorized room rejection"],
    ["expiredTokenRejected","expired token rejection"],
    ["unrelatedAccountDenied","non-pair token denial"],
    ["syntheticBothDirectionsVerified","two-way synthetic media"],
    ["roomCleanupVerified","room/participant cleanup"],
    ["rollbackPrepared","rollback and shared-service isolation"],
    ["websiteUnchanged","existing website health unchanged"],
  ];
  for (const [key,label] of checks) require(exactTrue(proof.checks?.[key]), label + " evidence missing");
  const observed = typeof proof.observedAt === "string" ? Date.parse(proof.observedAt) : NaN;
  require(Number.isFinite(observed) && observed <= now && now-observed <= 24*60*60*1000, "evidence must be observed within last 24 hours");
  for (const key of ["publicMediaEnabled","qaPairEnabled","billingEnabled","recordingEnabled","pushEnabled"])
    require(proof.flags?.[key] === false, key + " must remain explicitly false at preflight");
  return { valid: errors.length === 0, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error("usage");
    const evidence = JSON.parse(readFileSync(process.argv[2],"utf8"));
    const result = validateEvidence(evidence);
    if (!result.valid) {
      console.error("RTC QA preflight BLOCKED:");
      for (const error of result.errors) console.error("- " + error);
      process.exitCode=1;
    } else console.log("Evidence format/required assertions accepted. Not a live test or activation approval. Keep RTC OFF pending independent verification and explicit owner GO.");
  } catch {
    console.error("RTC QA preflight BLOCKED: missing or unreadable evidence JSON. Usage: node preflight.mjs <protected-evidence.json>");
    process.exitCode=1;
  }
}
