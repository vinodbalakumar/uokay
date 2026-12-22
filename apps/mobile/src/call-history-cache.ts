import * as SecureStore from "expo-secure-store";
import type { CallHistoryItem } from "@uokay/contracts";
import { fromCachedCallHistoryRows, toCachedCallHistoryRows, type CachedCallHistoryRow } from "./call-history-cache-model";

const CACHE_KEY = "uokay.call-history-cache.v1";
type CacheEnvelope = { userId: string; cachedAt: string; rows: CachedCallHistoryRow[] };

export async function saveCallHistoryCache(userId: string, items: CallHistoryItem[]): Promise<void> {
  try {
    const payload: CacheEnvelope = { userId, cachedAt: new Date().toISOString(), rows: toCachedCallHistoryRows(items) };
    await SecureStore.setItemAsync(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Cache writes are best-effort; the authenticated API response remains usable.
  }
}

export async function readCallHistoryCache(userId: string): Promise<{ items: CallHistoryItem[]; cachedAt: string } | null> {
  try {
    const raw = await SecureStore.getItemAsync(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope>;
    if (parsed.userId !== userId || !Array.isArray(parsed.rows) || typeof parsed.cachedAt !== "string") return null;
    const items = fromCachedCallHistoryRows(parsed.rows);
    return items.length ? { items, cachedAt: parsed.cachedAt } : null;
  } catch {
    return null;
  }
}

export async function clearCallHistoryCache(): Promise<void> {
  try { await SecureStore.deleteItemAsync(CACHE_KEY); } catch { /* A missing or unavailable cache is already cleared. */ }
}

export async function clearCallHistoryCacheForOtherAccount(userId: string): Promise<void> {
  try {
    const raw = await SecureStore.getItemAsync(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope>;
    if (typeof parsed.userId === "string" && parsed.userId !== userId) await clearCallHistoryCache();
  } catch {
    await clearCallHistoryCache();
  }
}
