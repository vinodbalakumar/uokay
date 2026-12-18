export type SpinLayoutMetrics = {
  compact: boolean;
  horizontalPadding: number;
  contentGap: number;
  wheelSize: number;
};

export function getSpinLayoutMetrics(width: number, height: number, fontScale = 1): SpinLayoutMetrics {
  const safeWidth = Number.isFinite(width) ? Math.max(0, width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.max(0, height) : 0;
  const safeFontScale = Number.isFinite(fontScale) ? Math.max(1, fontScale) : 1;
  const horizontalPadding = safeWidth < 360 ? 12 : 18;
  const contentWidth = Math.max(0, safeWidth - horizontalPadding * 2);
  const fontAdjustedHeight = safeHeight / Math.max(1, safeFontScale * 0.82);
  const wheelSize = Math.max(1, Math.round(Math.min(
    392,
    Math.max(1, safeWidth - 100),
    Math.max(1, contentWidth - 12),
    Math.max(1, fontAdjustedHeight * 0.42),
  )));

  return {
    compact: safeWidth < 380 || safeHeight < 740 || safeFontScale > 1.2,
    horizontalPadding,
    contentGap: safeWidth < 360 || safeHeight < 700 ? 5 : 7,
    wheelSize,
  };
}
