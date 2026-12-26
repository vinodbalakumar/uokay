/** The locked deck never accepts identifying/profile fields, even if a future API
 * accidentally includes them. Validated cards contain only opaque IDs and coarse scope.
 * Current server readiness is hard-off; this view model cannot unlock or spend. */
export const NEARBY_PAID_PREVIEW_PATH = "/api/v1/discovery/nearby-paid-preview";
export type LockedNearbyPreviewCard = Readonly<{
  cardId: string; matchScope: "CITY" | "STATE"; imageState: "LOCKED_PLACEHOLDER"; canUnlock: false;
}>;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const exact = (row: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
const noCards: readonly LockedNearbyPreviewCard[] = Object.freeze([]);

export function lockedNearbyCards(value: unknown): readonly LockedNearbyPreviewCard[] {
  if (!record(value) || !exact(value, ["status","cards","canUnlock"]) ||
      value.status !== "READY" || value.canUnlock !== false ||
      !Array.isArray(value.cards) || value.cards.length < 1 || value.cards.length > 25) return noCards;
  const result: LockedNearbyPreviewCard[] = [];
  const seen = new Set<string>();
  for (const card of value.cards) {
    if (!record(card) || !exact(card, ["cardId","matchScope","imageState","canUnlock"]) ||
        typeof card.cardId !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(card.cardId) ||
        (card.matchScope !== "CITY" && card.matchScope !== "STATE") ||
        card.imageState !== "LOCKED_PLACEHOLDER" || card.canUnlock !== false ||
        seen.has(card.cardId)) return noCards;
    seen.add(card.cardId);
    // Copy only validated coarse scope/opaque ID. No image URL or profile is retained.
    result.push({cardId:card.cardId,matchScope:card.matchScope,imageState:"LOCKED_PLACEHOLDER",canUnlock:false});
  }
  return result;
}

export function nearbyDeckIndex(offset: number, width: number, count: number): number {
  if (!Number.isFinite(offset) || !Number.isFinite(width) || width <= 0 || !Number.isInteger(count) || count < 1) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(offset / width)));
}
