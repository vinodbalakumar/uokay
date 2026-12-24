import { uniqueSpinSponsoredBanners, type SpinSponsoredBanner } from "@uokay/contracts";

const utcInstant = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));

// Explicit private operator configuration. No automatic fixture, third-party
// URL, click tracking, impression count, reward, invoice or billing action.
export function configuredQaSponsoredBanners(raw: string | undefined, now: number): SpinSponsoredBanner[] {
  if (!raw || raw.length > 4096) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > 2) return [];
    const active = value.filter(row => row && typeof row === "object" && row.approved === true && row.active === true &&
      utcInstant(row.startsAt) && Date.parse(row.startsAt) <= now &&
      utcInstant(row.expiresAt) && Date.parse(row.expiresAt) > now);
    return uniqueSpinSponsoredBanners(active, now);
  } catch { return []; }
}
