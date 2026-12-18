export type AvatarImageSource = { uri: string };
export type AvatarImageRole = "primary" | "fallback";

export type ResolvedAvatarImage = AvatarImageSource & { role: AvatarImageRole };

/** Accept only profile-image formats that the existing API accepts. */
export function resolveAvatarImageSource(value: string | null | undefined): AvatarImageSource | null {
  const uri = value?.trim();
  if (!uri) return null;
  if (/^https:\/\//i.test(uri)) {
    try {
      const parsed = new URL(uri);
      if (parsed.protocol === "https:" && parsed.hostname && !/\s/.test(uri)) return { uri };
    } catch {
      return null;
    }
  }
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(uri)) return { uri };
  return null;
}

/**
 * Resolve the uploaded image before the assigned fallback, while tracking which
 * slot failed. The role matters when both URLs happen to be the same: each slot
 * must be marked failed in turn before the bundled illustration is used.
 */
export function chooseAvatarImageSource(
  primaryValue: string | null | undefined,
  fallbackValue: string | null | undefined,
  failedPrimaryUri?: string | null,
  failedFallbackUri?: string | null,
): ResolvedAvatarImage | null {
  const primary = resolveAvatarImageSource(primaryValue);
  if (primary && primary.uri !== failedPrimaryUri) return { ...primary, role: "primary" };
  const fallback = resolveAvatarImageSource(fallbackValue);
  if (fallback && fallback.uri !== failedFallbackUri) return { ...fallback, role: "fallback" };
  return null;
}

export function getAvatarInitials(displayName: string | null | undefined): string {
  const words = displayName?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length === 0) return "";
  return words.length === 1
    ? Array.from(words[0]!).slice(0, 1).join("").toLocaleUpperCase()
    : `${Array.from(words[0]!)[0] ?? ""}${Array.from(words.at(-1)!)[0] ?? ""}`.toLocaleUpperCase();
}
