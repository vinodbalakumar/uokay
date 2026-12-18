import type { RoomCategory } from "@uokay/contracts";

export function buildRoomFilterQuery(language?: string, category?: RoomCategory): string {
  const query = new URLSearchParams();
  const normalizedLanguage = language?.trim();
  if (normalizedLanguage) query.set("language", normalizedLanguage);
  if (category) query.set("category", category);
  const value = query.toString();
  return value ? `?${value}` : "";
}
