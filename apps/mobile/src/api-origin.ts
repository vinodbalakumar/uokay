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
  const configured = configuredUrl?.trim();
  const configuredHost = configured ? hostFromPackagerUri(configured)?.replace(/^\[|\]$/g, "").toLowerCase() : null;
  const configuredIsLoopback = Boolean(configuredHost && (configuredHost === "localhost" || configuredHost === "::1" || /^127(?:\.\d{1,3}){3}$/.test(configuredHost)));
  // A localhost override points at the phone itself in Expo Go/dev builds.
  // Prefer the packager's reachable LAN host so local APIs work on devices.
  if (configured && !(development && platform !== "web" && configuredIsLoopback)) return configured.replace(/\/+$/, "");
  if (!development || !Number.isInteger(port) || port < 1 || port > 65535) return null;

  let host = hostFromPackagerUri(packagerHostUri);
  if (!host) return null;
  if ((host === "localhost" || host === "127.0.0.1") && platform === "android") host = "10.0.2.2";
  return `http://${host}:${port}`;
}
