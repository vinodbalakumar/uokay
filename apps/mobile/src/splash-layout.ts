// The source PNG is 1484 × 1060 logical image pixels and contains the full
// transparent neon heart, wordmark, and underline composition.
export const LOGO_IMAGE_WIDTH = 1484;
export const LOGO_IMAGE_HEIGHT = 1060;
export const LOGO_ASPECT_RATIO = LOGO_IMAGE_WIDTH / LOGO_IMAGE_HEIGHT;

export type LogoSize = { width: number; height: number };

export function fitLogoWithinBounds(maxWidth: number, maxHeight: number): LogoSize {
  const width = Math.max(0, Math.min(maxWidth, maxHeight * LOGO_ASPECT_RATIO));
  return { width, height: width / LOGO_ASPECT_RATIO };
}

export function getSplashLogoSize(width: number, height: number): LogoSize {
  const availableWidth = Math.max(0, Math.min(width * 0.74, 400, width - 48));
  return fitLogoWithinBounds(availableWidth, height * 0.4);
}

export const MIN_SPLASH_VISIBLE_MS = 5_000;

export function getSplashTimeRemaining(visibleAt: number, now: number): number {
  return Math.max(0, MIN_SPLASH_VISIBLE_MS - (now - visibleAt));
}

export function scheduleSplashCompletion(
  visibleAt: number,
  complete: () => void,
  now: () => number = Date.now,
  schedule: typeof setTimeout = setTimeout,
  cancel: typeof clearTimeout = clearTimeout,
) {
  const timer = schedule(complete, getSplashTimeRemaining(visibleAt, now()));
  return () => cancel(timer);
}
