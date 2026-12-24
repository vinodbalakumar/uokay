export type CallGiftCode = "heart" | "clap";
export type CallGiftCatalogItem = { code: CallGiftCode; label: string; emoji: string; credits: number };
export type CallGiftCatalog = { available: boolean; items: CallGiftCatalogItem[]; senderUnit: "DEMO_UCOINS"; receiptUnit: "DEMO_UCOINS"; redeemable: false; payoutAvailable: false };
export type CallGiftReceipt = { id: string; callId: string; senderId: string; recipientId: string; giftCode: CallGiftCode; senderPoints: number; recipientPoints: number; unit: "DEMO_UCOINS"; redeemable: false; createdAt: string };
export type PendingCallGift = { recipientId: string; giftCode: CallGiftCode; idempotencyKey: string };

export function callGiftItems(catalog: CallGiftCatalog | null): CallGiftCatalogItem[] {
  if (!catalog?.available || catalog.senderUnit !== "DEMO_UCOINS" || catalog.receiptUnit !== "DEMO_UCOINS" || catalog.redeemable !== false || catalog.payoutAvailable !== false || !Array.isArray(catalog.items)) return [];
  const items = catalog.items;
  if (items.length !== 2 || !items.some(item => item.code === "heart" && item.credits === 5 && item.emoji === "❤️") || !items.some(item => item.code === "clap" && item.credits === 10 && item.emoji === "👏")) return [];
  return items;
}

export function validCallGiftReceipt(receipt: CallGiftReceipt, callId: string, selfId: string, peerId: string): boolean {
  return Boolean(receipt && typeof receipt.id === "string" && receipt.callId === callId &&
    ((receipt.senderId === selfId && receipt.recipientId === peerId) || (receipt.senderId === peerId && receipt.recipientId === selfId)) &&
    (receipt.giftCode === "heart" || receipt.giftCode === "clap") &&
    Number.isSafeInteger(receipt.senderPoints) && receipt.senderPoints > 0 &&
    Number.isSafeInteger(receipt.recipientPoints) && receipt.recipientPoints > 0 &&
    receipt.unit === "DEMO_UCOINS" && receipt.redeemable === false && Number.isFinite(Date.parse(receipt.createdAt)));
}

export function parsePendingCallGift(raw: string, peerId: string): PendingCallGift {
  const gift = JSON.parse(raw) as PendingCallGift;
  if (gift.recipientId !== peerId || (gift.giftCode !== "heart" && gift.giftCode !== "clap") || !/^[a-zA-Z0-9._:-]{8,80}$/.test(gift.idempotencyKey)) throw new Error("Pending gift cannot be verified");
  return gift;
}
