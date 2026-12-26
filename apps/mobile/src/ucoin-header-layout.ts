/** Shared header geometry is deterministic; a constrained parent must not measure a collapsed balance. */
export function getUCoinHeaderMetrics(balance: number | null, loading: boolean, error: string, compact: boolean, fontScale = 1, showAddIcon = true) {
  const exact = balance !== null && Number.isFinite(balance) ? balance.toLocaleString() : null;
  const unavailable = Boolean(error) || exact === null;
  const display = unavailable ? (loading ? "…" : "—") : compact || exact.length > 7
    ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(balance!) : exact;
  // Keep the value visible even at increased system text size. The accessible label
  // retains the complete backend amount; the compact header is never a new balance.
  const scale = Math.max(1, Math.min(1.5, fontScale));
  const amountWidth = Math.ceil(Math.max(28, [...display].length * 9 * scale + 4));
  const iconSize = compact ? 14 : 16;
  const badgeWidth = (compact ? 5 : 7) + 4 + iconSize + 3 + amountWidth + (showAddIcon ? (compact ? 4 : 3) + 26 : 0);
  return { unavailable, exact, display, amountWidth, iconSize, badgeWidth };
}

export function getHomeCoinHeaderLayout(availableWidth: number, badgeWidth: number, compact: boolean) {
  const actionsGap = compact ? 8 : 12;
  const controlsWidth = badgeWidth + 2 * 48 + 2 * actionsGap;
  // The right side uses its reserved natural width, never a measured (possibly
  // collapsed) slot. Keep the logo centered when both fixed slots fit; otherwise
  // give the avatar its own fixed width and the logo remaining space, or wrap.
  const symmetricRoom = availableWidth - controlsWidth * 2 - 14 - 2;
  const leftWidth = symmetricRoom >= 48 ? controlsWidth : 54;
  const logoRoom = availableWidth - leftWidth - controlsWidth - 14 - 2;
  const stacked = logoRoom < 48;
  const logoWidth = Math.min(112, Math.max(48, stacked ? availableWidth - 54 - 7 : logoRoom));
  return { stacked, logoWidth, actionsGap, controlsWidth, leftWidth };
}

/** Equal-width outer slots keep Connect's logo at the true header midpoint. */
export function getConnectCenteredHeaderLayout(availableWidth: number, badgeWidth: number) {
  const gap = 6;
  const accountWidth = 46 + 8 + badgeWidth;
  const actionsWidth = 2 * 48 + 4;
  const sideWidth = Math.max(accountWidth, actionsWidth);
  const preferredLogoWidth = 66;
  const stacked = availableWidth < 2 * sideWidth + 2 * gap + preferredLogoWidth;
  // Both actions retain 48dp targets. At exceptionally narrow widths they stay
  // together on a second header row instead of squeezing the centered logo.
  const actionsBelow = availableWidth < 2 * actionsWidth + 2 * gap + 48;
  const reservedSideWidth = actionsBelow ? 0 : stacked ? actionsWidth : sideWidth;
  const logoWidth = Math.max(1, Math.min(preferredLogoWidth, availableWidth - 2 * reservedSideWidth - 2 * gap));
  return { stacked, actionsBelow, actionsWidth, gap, reservedSideWidth, logoWidth };
}
