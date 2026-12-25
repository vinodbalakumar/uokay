export type CallGiftCode = "heart" | "clap";
export type CallGiftCatalogItem = { code: CallGiftCode; label: string; emoji: string; credits: number };
export type CallGiftCatalog = { available: boolean; items: CallGiftCatalogItem[]; senderUnit: "DEMO_UCOINS"; receiptUnit: "DEMO_UCOINS"; redeemable: false; payoutAvailable: false };
export type CallGiftReceipt = { id: string; callId: string; senderId: string; recipientId: string; giftCode: CallGiftCode; senderPoints: number; recipientPoints: number; unit: "DEMO_UCOINS"; redeemable: false; createdAt: string };
export type PendingCallGift = { recipientId: string; giftCode: CallGiftCode; idempotencyKey: string };

const knownGifts = {
  heart: { label: "Heart", emoji: "❤️", credits: 5 },
  clap: { label: "Clap", emoji: "👏", credits: 10 },
} as const;

export function callGiftItems(catalog: CallGiftCatalog | null): CallGiftCatalogItem[] {
  if (catalog?.available !== true || catalog.senderUnit !== "DEMO_UCOINS" || catalog.receiptUnit !== "DEMO_UCOINS" || catalog.redeemable !== false || catalog.payoutAvailable !== false || !Array.isArray(catalog.items)) return [];
  const items = catalog.items;
  // An exact server-owned catalog, never a client-provided price or paid gift.
  if (items.length !== 2 || !items.some(item => item?.code === "heart" && item.label === knownGifts.heart.label && item.credits === knownGifts.heart.credits && item.emoji === knownGifts.heart.emoji) || !items.some(item => item?.code === "clap" && item.label === knownGifts.clap.label && item.credits === knownGifts.clap.credits && item.emoji === knownGifts.clap.emoji)) return [];
  return items.map(({code,label,emoji,credits}) => ({code,label,emoji,credits}));
}

export function validCallGiftReceipt(receipt: CallGiftReceipt, callId: string, selfId: string, peerId: string): boolean {
  return Boolean(receipt && typeof receipt.id === "string" && receipt.id.length > 0 && selfId !== peerId && receipt.callId === callId &&
    ((receipt.senderId === selfId && receipt.recipientId === peerId) || (receipt.senderId === peerId && receipt.recipientId === selfId)) &&
    (receipt.giftCode === "heart" || receipt.giftCode === "clap") &&
    receipt.senderPoints === knownGifts[receipt.giftCode].credits &&
    receipt.recipientPoints === knownGifts[receipt.giftCode].credits &&
    receipt.unit === "DEMO_UCOINS" && receipt.redeemable === false && typeof receipt.createdAt === "string" && Number.isFinite(Date.parse(receipt.createdAt)));
}

/** Preserve only verified server receipts; deduplicate poll/POST races without losing a newer receipt. */
export function mergeCallGiftReceipts(current: CallGiftReceipt[], fresh: unknown, callId: string, selfId: string, peerId: string): CallGiftReceipt[] {
  const rows = [...current, ...(Array.isArray(fresh) ? fresh : [])];
  const unique = new Map<string, CallGiftReceipt>();
  for (const row of rows) {
    if (validCallGiftReceipt(row, callId, selfId, peerId)) unique.set(row.id, row);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 30);
}

/** A retry can reconcile an already-sent gift even if the balance has since changed. */
export function canConfirmCallGift(input: { item: CallGiftCatalogItem | undefined; pending: PendingCallGift | null; mediaAvailable: boolean; storageReady: boolean; busy: boolean; balance: number | null; peerId: string }): boolean {
  const { item, pending, mediaAvailable, storageReady, busy, balance, peerId } = input;
  if (!item || !mediaAvailable || !storageReady || busy || (item.code !== "heart" && item.code !== "clap") || item.credits !== knownGifts[item.code].credits || item.label !== knownGifts[item.code].label || item.emoji !== knownGifts[item.code].emoji) return false;
  if (pending) return pending.recipientId === peerId && pending.giftCode === item.code;
  return balance !== null && Number.isSafeInteger(balance) && balance >= item.credits;
}

export function parsePendingCallGift(raw: string, peerId: string): PendingCallGift {
  const gift = JSON.parse(raw) as PendingCallGift;
  if (!gift || gift.recipientId !== peerId || (gift.giftCode !== "heart" && gift.giftCode !== "clap") || typeof gift.idempotencyKey !== "string" || !/^[a-zA-Z0-9._:-]{8,80}$/.test(gift.idempotencyKey)) throw new Error("Pending gift cannot be verified");
  return { recipientId: gift.recipientId, giftCode: gift.giftCode, idempotencyKey: gift.idempotencyKey };
}
