// Prefer legible, naturally wrapping text and drop optional decoration before crowding it.
export function getHomeSpinBannerLayout(cardWidth: number, fontScale: number): {
  stacked: boolean;
  gift: "none" | "compact" | "full";
} {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  // 24px padding, 58px artwork, two gaps, and a scalable action pill budget.
  const remaining = cardWidth - 24 - 58 - 18 - Math.max(84, 70 * scale + 24);
  const minimumCopy = 110 * scale;
  if (remaining < minimumCopy) return { stacked: true, gift: "none" };
  if (remaining >= minimumCopy + 83) return { stacked: false, gift: "full" };
  if (remaining >= minimumCopy + 57) return { stacked: false, gift: "compact" };
  return { stacked: false, gift: "none" };
}
