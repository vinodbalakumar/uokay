const SITE_BASE_PATTERN = /^\/(?:[A-Za-z0-9._~-]+\/)*$/;

export function resolveViteBase(value: string | undefined): string {
  const base = value?.trim();
  if (!base) return "/";
  if (!SITE_BASE_PATTERN.test(base) || base.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error("VITE_BASE must be / or an absolute slash-terminated site path.");
  }
  return base;
}
