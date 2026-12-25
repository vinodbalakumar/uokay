// Keep approved wheel and gift art visible. The gift occupies the title row,
// never the subtitle's width; stack the action when readable copy needs room.
export function getHomeSpinBannerLayout(cardWidth: number, fontScale: number): {
  stacked: boolean;
  gift: "compact" | "full";
} {
  const scale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  // 24px padding, 58px artwork, two gaps, and a scalable action pill budget.
  const remaining = cardWidth - 24 - 58 - 18 - Math.max(84, 70 * scale + 24);
  const minimumCopy = 110 * scale;
  const stacked = remaining < minimumCopy;
  // A larger motif is reserved for genuinely spacious rows only.
  return { stacked, gift: !stacked && remaining >= minimumCopy + 100 ? "full" : "compact" };
}
