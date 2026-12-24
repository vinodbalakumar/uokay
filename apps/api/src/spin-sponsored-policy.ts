import { uniqueSpinSponsoredBanners, type SpinSponsoredBanner } from "@uokay/contracts";

// Explicit private operator configuration. No automatic fixture, third-party
// URL, click tracking, impression count, reward, invoice or billing action.
export function configuredQaSponsoredBanners(raw: string | undefined, now: number): SpinSponsoredBanner[] {
  if (!raw || raw.length > 4096) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > 2) return [];
    const active = value.filter(row => row && typeof row === "object" && row.approved === true && row.active === true &&
      typeof row.startsAt === "string" && Number.isFinite(Date.parse(row.startsAt)) && Date.parse(row.startsAt) <= now &&
      typeof row.expiresAt === "string" && Date.parse(row.expiresAt) > now);
    return uniqueSpinSponsoredBanners(active, now);
  } catch { return []; }
}
