import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

type IpFamily = 4 | 6;
type ParsedIp = { family: IpFamily; value: bigint };
type Cidr = { family: IpFamily; network: bigint; prefix: number };

const IPV4_BITS = 32;
const IPV6_BITS = 128;

/**
 * Resolve the originating client address without trusting client supplied
 * forwarding headers. Forwarded IPs are considered only when the TCP peer is
 * inside an explicitly configured trusted proxy CIDR.
 */
export function trustedClientIp(input: {
  remoteAddress?: string | null;
  forwardedFor?: string | string[] | null;
  trustedProxyCidrs?: readonly string[];
}): string | null {
  const remote = parseIp(input.remoteAddress ?? "");
  if (!remote) return null;

  const trusted = (input.trustedProxyCidrs ?? []).map(parseCidr).filter((value): value is Cidr => value !== null);
  if (!trusted.some((cidr) => contains(cidr, remote))) return formatIp(remote);

  const header = Array.isArray(input.forwardedFor) ? input.forwardedFor.join(",") : input.forwardedFor;
  // A known proxy without an originating client boundary must not be
  // mistaken for the user's own address (especially a public proxy IP).
  if (!header?.trim()) return null;

  const chain = header.split(",").map(parseIp);
  if (chain.some((entry) => entry === null)) return null;
  // Walk inward from the trusted socket. The first non-trusted hop is the
  // client boundary; entries farther left are untrusted claims and ignored.
  const hops = [...chain as ParsedIp[], remote];
  let index = hops.length - 1;
  while (index > 0 && trusted.some((cidr) => contains(cidr, hops[index]!))) index -= 1;
  if (trusted.some((cidr) => contains(cidr, hops[index]!))) return null;
  return formatIp(hops[index]!);
}

/**
 * Strict private-tunnel mode: the gateway first authenticates its ingress
 * boundary and emits exactly one sanitized header. Accept no claims from
 * direct peers, no comma chains, no wildcards or shared network CIDRs.
 */
export function trustedSingleGeoClientIp(input: {
  remoteAddress?: string | null;
  clientHeader?: string | string[] | null;
  proxyAuthHeader?: string | string[] | null;
  expectedProxyToken?: string | null;
  trustedProxyCidrs?: readonly string[];
}): string | null {
  // A Docker address could be recycled after a container is recreated.
  // Authenticate the exact proxy using an independent runtime-only secret.
  const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
  const expected = input.expectedProxyToken;
  const presented = input.proxyAuthHeader;
  if (!expected || !tokenPattern.test(expected) || typeof presented !== "string" || !tokenPattern.test(presented) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(presented))) return null;
  const remote = parseIp(input.remoteAddress ?? "");
  if (!remote) return null;
  const configured = (input.trustedProxyCidrs ?? []).map(parseCidr).filter((range): range is Cidr => range !== null);
  const exact = configured.filter(range => range.prefix === (range.family === 4 ? IPV4_BITS : IPV6_BITS));
  // Fail closed on any malformed, broad or shared trusted-peer configuration.
  if (!exact.length || exact.length !== (input.trustedProxyCidrs ?? []).length ||
      !exact.some(range => contains(range, remote))) return null;
  if (typeof input.clientHeader !== "string" || !/^[0-9a-fA-F:.]+$/.test(input.clientHeader) || !isIP(input.clientHeader)) return null;
  const candidate = parseIp(input.clientHeader);
  if (!candidate || exact.some(range => contains(range, candidate))) return null;
  const address = formatIp(candidate);
  return isPublicIp(address) ? address : null;
}

/** Geo databases should never be queried for local, private, or reserved IPs. */
export function isPublicIp(raw: string): boolean {
  const ip = parseIp(raw);
  if (!ip) return false;
  if (ip.family === 4) {
    const reserved: Cidr[] = [
      cidr("0.0.0.0/8"), cidr("10.0.0.0/8"), cidr("100.64.0.0/10"), cidr("127.0.0.0/8"),
      cidr("169.254.0.0/16"), cidr("172.16.0.0/12"), cidr("192.0.0.0/24"), cidr("192.0.2.0/24"),
      cidr("192.168.0.0/16"), cidr("198.18.0.0/15"), cidr("198.51.100.0/24"), cidr("203.0.113.0/24"),
      cidr("224.0.0.0/4"), cidr("240.0.0.0/4"),
    ];
    return !reserved.some((range) => contains(range, ip));
  }
  // Only global unicast IPv6 is eligible; reject documentation, benchmarking
  // and special-use prefixes rather than interpolating a proxy/local address.
  const reserved = ["2001:db8::/32", "2001:2::/48", "2001:10::/28", "2001:20::/28", "2002::/16", "3fff::/20"].map(cidr);
  return contains(cidr("2000::/3"), ip) && !reserved.some((range) => contains(range, ip));
}

function parseIp(raw: string): ParsedIp | null {
  const value = unquoteAddress(raw.trim());
  const family = isIP(value);
  if (family === 4) return { family: 4, value: ipv4ToBigInt(value) };
  if (family !== 6) return null;
  const normalized = value.toLowerCase();
  // Treat IPv4-mapped IPv6 addresses as IPv4 so proxy ranges and reserved
  // address checks behave consistently across Node and reverse proxies.
  if (normalized.startsWith("::ffff:")) {
    const mappedV4 = normalized.slice(7);
    if (isIP(mappedV4) === 4) return { family: 4, value: ipv4ToBigInt(mappedV4) };
  }
  const bits = ipv6ToBigInt(normalized);
  // IPv4-mapped IPv6 may be expressed as hex rather than dotted decimal.
  if ((bits >> 32n) === 0xffffn) return { family: 4, value: bits & 0xffffffffn };
  return { family: 6, value: bits };
}

function unquoteAddress(raw: string): string {
  let value = raw;
  if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end > 0 && (value.length === end + 1 || /^:\d+$/.test(value.slice(end + 1)))) value = value.slice(1, end);
  } else if (isIP(value) === 0) {
    // Accept IPv4:port from common proxy formats, while leaving bare IPv6
    // addresses intact (they contain multiple colons).
    const match = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(value);
    if (match) value = match[1]!;
  }
  return value;
}

function parseCidr(raw: string): Cidr | null {
  const [address, rawPrefix, extra] = raw.trim().split("/");
  if (!address || extra !== undefined) return null;
  const ip = parseIp(address);
  if (!ip) return null;
  const max = ip.family === 4 ? IPV4_BITS : IPV6_BITS;
  if (rawPrefix !== undefined && !/^\d+$/.test(rawPrefix)) return null;
  const prefix = rawPrefix === undefined ? max : Number(rawPrefix);
  // Never permit catch-all forwarding trust, even by misconfiguration.
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > max) return null;
  const mask = prefix === 0 ? 0n : ((1n << BigInt(prefix)) - 1n) << BigInt(max - prefix);
  return { family: ip.family, network: ip.value & mask, prefix };
}

function cidr(raw: string): Cidr {
  const result = parseCidr(raw);
  if (!result) throw new Error("Invalid internal CIDR constant.");
  return result;
}

function contains(range: Cidr, ip: ParsedIp): boolean {
  if (range.family !== ip.family) return false;
  const bits = range.family === 4 ? IPV4_BITS : IPV6_BITS;
  const mask = range.prefix === 0 ? 0n : ((1n << BigInt(range.prefix)) - 1n) << BigInt(bits - range.prefix);
  return (ip.value & mask) === range.network;
}

function formatIp(ip: ParsedIp): string {
  // Keep canonicalization deterministic without exposing the address outside
  // trusted backend code. The string is ephemeral and must not be persisted.
  if (ip.family === 4) {
    return [24n, 16n, 8n, 0n].map((shift) => Number((ip.value >> shift) & 255n)).join(".");
  }
  const groups = Array.from({ length: 8 }, (_, index) => Number((ip.value >> BigInt((7 - index) * 16)) & 0xffffn));
  return groups.map((part) => part.toString(16)).join(":");
}

function ipv4ToBigInt(address: string): bigint {
  return address.split(".").reduce((value, octet) => (value << 8n) | BigInt(Number(octet)), 0n);
}

function ipv6ToBigInt(address: string): bigint {
  if (address.includes(".")) {
    const separator = address.lastIndexOf(":");
    const embeddedV4 = address.slice(separator + 1);
    const v4 = ipv4ToBigInt(embeddedV4);
    const upper = Number((v4 >> 16n) & 0xffffn).toString(16);
    const lower = Number(v4 & 0xffffn).toString(16);
    const prefix = address.slice(0, separator + 1);
    address = `${prefix}${upper}:${lower}`;
  }
  const halves = address.split("::");
  const left = halves[0] ? halves[0]!.split(":") : [];
  const right = halves.length > 1 && halves[1] ? halves[1]!.split(":") : [];
  const missing = 8 - left.length - right.length;
  const groups = halves.length > 1 ? [...left, ...Array(Math.max(0, missing)).fill("0"), ...right] : left;
  return groups.reduce((value, group) => (value << 16n) | BigInt(Number.parseInt(group || "0", 16)), 0n);
}
