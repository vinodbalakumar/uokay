type ApiOriginOptions = {
  configuredUrl?: string | null;
  packagerHostUri?: string | null;
  development: boolean;
  platform: string;
  port?: number;
};

function hostFromPackagerUri(value: string | null | undefined) {
  if (!value?.trim()) return null;
  const address = value.trim().replace(/^[a-z][a-z\d+.-]*:\/\//i, "").split(/[/?#]/, 1)[0];
  if (!address) return null;
  if (address.startsWith("[")) {
    const end = address.indexOf("]");
    return end > 0 ? address.slice(0, end + 1) : null;
  }
  return address.split(":", 1)[0] || null;
}

export function resolveApiOrigin({ configuredUrl, packagerHostUri, development, platform, port = 8080 }: ApiOriginOptions) {
  return resolveApiOrigins({ configuredUrl, packagerHostUri, development, platform, port })[0] ?? null;
}

/** Return a primary development API address and a simulator-only fallback. */
export function resolveApiOrigins({ configuredUrl, packagerHostUri, development, platform, port = 8080 }: ApiOriginOptions): string[] {
  const configured = configuredUrl?.trim();
  const configuredHost = configured ? hostFromPackagerUri(configured)?.replace(/^\[|\]$/g, "").toLowerCase() : null;
  const configuredIsLoopback = Boolean(configuredHost && (configuredHost === "localhost" || configuredHost === "::1" || /^127(?:\.\d{1,3}){3}$/.test(configuredHost)));
  // A localhost override points at the phone itself in Expo Go/dev builds.
  // Prefer the packager's reachable LAN host so local APIs work on devices.
  if (configured && !(development && platform !== "web" && configuredIsLoopback)) return [configured.replace(/\/+$/, "")];
  if (!development || !Number.isInteger(port) || port < 1 || port > 65535) return [];

  let host = hostFromPackagerUri(packagerHostUri);
  if (!host) return [];
  if ((host === "localhost" || host === "127.0.0.1") && platform === "android") host = "10.0.2.2";
  const primary = `http://${host}:${port}`;
  // Android emulators cannot reach the host computer through its LAN address.
  // Keep that address first for physical devices; try the emulator host bridge
  // only if the LAN request itself fails. Explicit non-loopback API URLs above
  // remain authoritative and are never rewritten.
  if (platform === "android" && host !== "10.0.2.2") return [primary, `http://10.0.2.2:${port}`];
  return [primary];
}
