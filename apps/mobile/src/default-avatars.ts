import type { UserGender } from "@uokay/contracts";

export type AvatarIllustrationCategory = "FEMALE" | "MALE" | "NEUTRAL";
export type AvatarIllustration = { category: AvatarIllustrationCategory; index: number; assetKey: string };

export const DEFAULT_AVATAR_KEYS = {
  FEMALE: Array.from({ length: 28 }, (_, index) => `uokay-avatar:female-${String(index + 1).padStart(2, "0")}`),
  MALE: Array.from({ length: 27 }, (_, index) => `uokay-avatar:male-${String(index + 1).padStart(2, "0")}`),
  NEUTRAL: Array.from({ length: 6 }, (_, index) => `uokay-avatar:neutral-${String(index + 1).padStart(2, "0")}`),
} satisfies Record<AvatarIllustrationCategory, string[]>;

const avatarAssetPattern = /^uokay-avatar:(female|male|neutral)-(\d{2})$/i;

export function parseAvatarIllustration(assetKey?: string | null): AvatarIllustration | null {
  const match = assetKey?.trim().match(avatarAssetPattern);
  if (!match) return null;
  const category = match[1].toUpperCase() as AvatarIllustrationCategory;
  const index = Number(match[2]);
  const collection = DEFAULT_AVATAR_KEYS[category];
  if (!collection[index - 1] || collection[index - 1] !== assetKey?.trim().toLowerCase()) return null;
  return { category, index, assetKey: collection[index - 1] };
}

/** Keep image failures within the same collection and return no false substitute after all files fail. */
export function resolveFallbackAvatarKey(assetKey: string, failedKeys: readonly string[]): string | null {
  const avatar = parseAvatarIllustration(assetKey);
  if (!avatar) return null;
  if (!failedKeys.includes(avatar.assetKey)) return avatar.assetKey;
  return DEFAULT_AVATAR_KEYS[avatar.category].find((key) => !failedKeys.includes(key)) ?? null;
}

/** Temporary illustration while the persisted catalog assignment is being recovered. */
export function temporaryAvatarKey(gender: UserGender | null | undefined): string {
  if (gender === "FEMALE") return DEFAULT_AVATAR_KEYS.FEMALE[0];
  if (gender === "MALE") return DEFAULT_AVATAR_KEYS.MALE[0];
  return DEFAULT_AVATAR_KEYS.NEUTRAL[0];
}
