import { Ionicons } from "@expo/vector-icons";
import { UCoinIcon } from "./UCoinHeaderBadge";
import type { AuthSession } from "@uokay/contracts";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LocalizedText as Text } from "./localization";
import { callGiftItems, canConfirmCallGift, mergeCallGiftReceipts, parsePendingCallGift, validCallGiftReceipt, type CallGiftCatalog, type CallGiftCode, type CallGiftReceipt, type PendingCallGift } from "./call-gifts";
import { ApiRequestError, getCallGiftCatalog, getCallGifts, sendCallGift } from "./services/api";
import { colors, sizes } from "./theme";

type CatalogState = "loading" | "available" | "unavailable" | "error";

export function CallGiftTray({ session, callId, peerId, balance, onBalanceChanged, mediaAvailable = false }: { session: AuthSession; callId: string; peerId: string; balance: number | null; onBalanceChanged: () => void; mediaAvailable?: boolean }) {
  const [catalog, setCatalog] = useState<CallGiftCatalog | null>(null);
  const [catalogState, setCatalogState] = useState<CatalogState>("loading");
  const [receipts, setReceipts] = useState<CallGiftReceipt[]>([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<CallGiftCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingCallGift | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const sessionRef = useRef(session); sessionRef.current = session;
  const refreshRef = useRef(onBalanceChanged); refreshRef.current = onBalanceChanged;
  const mediaRef = useRef(mediaAvailable); mediaRef.current = mediaAvailable;
  const catalogRef = useRef<CallGiftCatalog | null>(null);
  const balanceRef = useRef(balance); balanceRef.current = balance;
  const mounted = useRef(false);
  const lock = useRef(false);
  const pendingRef = useRef<PendingCallGift | null>(null);
  const newestRef = useRef<string | null>(null);
  const refreshCatalogRef = useRef<() => void>(() => undefined);
  const storageKey = "call-gift-pending-" + session.user.id + "-" + callId;
  const items = callGiftItems(catalog);
  const chosen = items.find(item => item.code === (pending?.giftCode ?? selected));
  const canSend = canConfirmCallGift({ item: chosen, pending, mediaAvailable, storageReady, busy, balance, peerId });

  useEffect(() => {
    mounted.current = true;
    let alive = true;
    let fetching = false;
    void SecureStore.getItemAsync(storageKey).then(raw => {
      if (!alive) return;
      const gift = raw ? parsePendingCallGift(raw, peerId) : null;
      pendingRef.current = gift; setPending(gift); setStorageReady(true);
    }).catch(() => { if (alive) setError("Could not verify an earlier gift. Sending is unavailable."); });
    const refresh = async () => {
      if (fetching || !alive) return;
      fetching = true;
      try {
        const next = await getCallGiftCatalog(sessionRef.current, callId);
        if (!alive) return;
        const activeCatalog = callGiftItems(next).length > 0;
        const safeCatalog = activeCatalog ? next : null;
        catalogRef.current = safeCatalog;
        setCatalog(safeCatalog);
        setCatalogState(activeCatalog ? "available" : "unavailable");
        if (!activeCatalog) return;
        try {
          const rows = await getCallGifts(sessionRef.current, callId);
          if (!alive) return;
          const safe = mergeCallGiftReceipts([], rows, callId, session.user.id, peerId);
          setReceipts(current => mergeCallGiftReceipts(current, safe, callId, session.user.id, peerId));
          const newest = safe[0]?.id ?? null;
          if (newest && newest !== newestRef.current) { newestRef.current = newest; refreshRef.current(); }
        } catch { /* No invented receipt or optimistic transfer if history cannot be fetched. */ }
      } catch {
        if (alive) { catalogRef.current = null; setCatalog(null); setCatalogState("error"); }
      } finally { fetching = false; }
    };
    refreshCatalogRef.current = () => void refresh();
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => { mounted.current = false; alive = false; clearInterval(timer); refreshCatalogRef.current = () => undefined; };
  }, [session.user.id, callId, peerId, storageKey]);

  async function send(code: CallGiftCode) {
    const item = callGiftItems(catalogRef.current).find(value => value.code === code);
    if (!mounted.current || !canConfirmCallGift({ item, pending: pendingRef.current, mediaAvailable: mediaRef.current, storageReady, busy: lock.current, balance: balanceRef.current, peerId }) || !item) return;
    lock.current = true; setBusy(true); setError(""); setFeedback("");
    const gift = pendingRef.current ?? { recipientId: peerId, giftCode: code, idempotencyKey: randomUUID() };
    try {
      // The same exact key and payload survive uncertain network or navigation.
      if (!pendingRef.current) {
        await SecureStore.setItemAsync(storageKey, JSON.stringify(gift));
        if (!mounted.current) return;
        pendingRef.current = gift; setPending(gift);
      }
      // Recheck after asynchronous storage; do not initiate gifts after media ends.
      if (!mediaRef.current || !callGiftItems(catalogRef.current).some(value => value.code === code)) {
        setError("Gift is waiting. Retry this gift when the call is connected.");
        return;
      }
      const receipt = await sendCallGift(sessionRef.current, callId, gift);
      if (!validCallGiftReceipt(receipt, callId, session.user.id, peerId) || receipt.senderId !== session.user.id || receipt.giftCode !== code) throw new Error("Gift receipt could not be verified.");
      if (mounted.current) {
        setReceipts(current => mergeCallGiftReceipts(current, [receipt], callId, session.user.id, peerId));
        setFeedback("Sent " + item.emoji + " · " + receipt.senderPoints + " UCoins.");
        refreshRef.current();
      }
      // Clear only after verified server receipt, not on timeout or retry409.
      try { await SecureStore.deleteItemAsync(storageKey); }
      catch { if (mounted.current) setError("Gift confirmed. Retry this same gift to clear the local retry record."); return; }
      if (!mounted.current) return;
      pendingRef.current = null; setPending(null); setSelected(null);
    } catch (e) {
      if (mounted.current) setError(e instanceof ApiRequestError && e.code === "CALL_GIFT_INSUFFICIENT_POINTS" ? "Not enough UCoins. No gift was confirmed." :
        pendingRef.current ? "Gift not confirmed. Retry the same gift." : "Could not safely prepare the gift. Try again.");
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  const latest = receipts[0];
  const emoji = latest?.giftCode === "heart" ? "❤️" : "👏";
  return <View style={styles.line}>
    <Pressable testID="call-gifts-open" accessibilityRole="button" accessibilityLabel="Gifts" accessibilityHint={catalogState === "available" && mediaAvailable ? "Choose a gift to send" : "Check gift availability"} onPress={() => { setOpen(true); setSelected(pendingRef.current?.giftCode ?? null); refreshCatalogRef.current(); }} style={({ pressed }) => [styles.giftButton, pressed && styles.pressed]}>
      <View style={styles.giftIcon}><Ionicons name="gift-outline" size={21} color={colors.primaryButton}/></View><Text style={styles.giftText}>Gifts</Text>
    </Pressable>
    {latest ? <View style={styles.receiptPill}><Text style={styles.receiptEmoji}>{emoji}</Text><Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.latest}>{latest.senderId === session.user.id ? "Sent " + latest.senderPoints : "Received " + latest.recipientPoints} UCoins</Text></View> : null}
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <SafeAreaView edges={["bottom","left","right","top"]} style={styles.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.heading}><View style={styles.headingIdentity}><Ionicons name="gift-outline" size={23} color={colors.primaryButton}/><Text accessibilityRole="header" style={styles.title}>Send a gift</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close gifts" onPress={() => setOpen(false)} style={styles.close}><Ionicons name="close" size={24} color={colors.textPrimary}/></Pressable></View>
          <ScrollView bounces={false} contentContainerStyle={styles.sheetContent} showsVerticalScrollIndicator={false}>
            {catalogState === "loading" ? <View style={styles.notice}><ActivityIndicator color={colors.primaryButton}/><Text style={styles.caption}>Checking gifts…</Text></View> :
              catalogState === "error" ? <View style={styles.notice}><Ionicons name="cloud-offline-outline" size={23} color={colors.textMuted}/><Text style={styles.noticeTitle}>Couldn't load gifts</Text><Pressable accessibilityRole="button" onPress={() => { setCatalogState("loading"); refreshCatalogRef.current(); }} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View> :
              catalogState === "unavailable" ? <View style={styles.notice}><Ionicons name="gift-outline" size={25} color={colors.textMuted}/><Text style={styles.noticeTitle}>Gifts unavailable</Text><Text style={styles.caption}>No gifts can be sent on this call.</Text></View> :
              <>
                <View style={styles.balanceRow}><Text style={styles.caption}>Available balance</Text><View style={styles.balance}><UCoinIcon size={15} /><Text style={styles.balanceText}>{balance === null ? "Unavailable" : balance.toLocaleString()} UCoins</Text></View></View>
                <View style={styles.choices}>{items.map(item => {
                  const isSelected = chosen?.code === item.code;
                  const disabled = busy || !mediaAvailable || !storageReady || (pending !== null ? pending.giftCode !== item.code : balance === null || balance < item.credits);
                  return <Pressable key={item.code} testID={"call-gift-"+item.code} accessibilityRole="radio" accessibilityLabel={item.label+" for "+item.credits+" UCoins"} accessibilityState={{disabled, checked:isSelected}} disabled={disabled} onPress={() => { setSelected(item.code); setFeedback(""); }} style={[styles.choice, isSelected && styles.selectedChoice, disabled && !isSelected && styles.disabled]}>
                    <Text style={styles.emoji}>{item.emoji}</Text><Text style={styles.choiceLabel}>{item.label}</Text><Text style={styles.cost}>{item.credits} UCoins</Text>{isSelected ? <Ionicons name="checkmark-circle" size={18} color={colors.primaryButton} style={styles.choiceCheck}/> : null}
                  </Pressable>;
                })}</View>
                {!mediaAvailable ? <Text style={styles.caption}>Connect the call to send gifts.</Text> : null}
                {pending ? <Text style={styles.caption}>Retry the same gift safely.</Text> : null}
                <Pressable testID="call-gift-confirm" accessibilityRole="button" accessibilityState={{ disabled: !canSend, busy }} disabled={!canSend} onPress={() => { if (chosen) void send(chosen.code); }} style={({ pressed }) => [styles.confirm, !canSend && styles.disabled, pressed && styles.pressed]}>
                  {busy ? <ActivityIndicator color={colors.white}/> : <Ionicons name="gift-outline" size={19} color={colors.white}/>}
                  <Text style={styles.confirmText}>{busy ? "Sending…" : pending && chosen ? "Retry " + chosen.label : chosen ? "Send " + chosen.label + " · " + chosen.credits + " UCoins" : "Choose a gift"}</Text>
                </Pressable>
                <Text style={styles.caption}>Gifts have no cash or withdrawal value.</Text>
              </>}
            {!storageReady && !error && catalogState === "available" ? <ActivityIndicator color={colors.primaryButton}/> : null}
            {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  line: { width: "100%", flexDirection: "row", alignItems: "center", gap: 8 },
  giftButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 7, paddingRight: 12, paddingLeft: 5, borderRadius: 24, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.pinkBorder },
  giftIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  giftText: { color: colors.primaryButton, fontWeight: "800", fontSize: 13 },
  pressed: { opacity: 0.76 },
  receiptPill: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.pinkSurfaceSoft },
  receiptEmoji: { fontSize: 16 }, latest: { flex: 1, color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  overlay: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: colors.scrim },
  sheet: { width: "100%", maxWidth: 520, maxHeight: "85%", paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.white },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.inputBorder, alignSelf: "center", marginBottom: 3 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headingIdentity: { flexDirection: "row", alignItems: "center", flex: 1, gap: 9 },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", flexShrink: 1 },
  close: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
  sheetContent: { gap: 12, paddingBottom: 4 }, notice: { minHeight: 96, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: colors.background },
  noticeTitle: { color: colors.textPrimary, fontWeight: "800", textAlign: "center", fontSize: 15 },
  retry: { minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }, retryText: { color: colors.primaryButton, fontWeight: "800" },
  balanceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  balance: { flexDirection: "row", alignItems: "center", gap: 5 }, balanceText: { color: colors.coinText, fontSize: 14, fontWeight: "800" },
  caption: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  choices: { flexDirection: "row", gap: 10 },
  choice: { flex: 1, minWidth: 0, minHeight: 104, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: 9, gap: 4 },
  selectedChoice: { borderColor: colors.primaryButton, backgroundColor: colors.pinkSurfaceSoft },
  choiceCheck: { position: "absolute", right: 7, top: 7 },
  emoji: { fontSize: 30 }, choiceLabel: { fontSize: 14, color: colors.textPrimary, fontWeight: "800" },
  cost: { fontSize: 12, color: colors.primaryButton, fontWeight: "800" },
  confirm: { width: "100%", minHeight: sizes.touchTarget, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.primaryButton, flexDirection: "row", borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 8 },
  confirmText: { color: colors.white, fontWeight: "800", fontSize: 14, flexShrink: 1, textAlign: "center" },
  disabled: { opacity: 0.5 }, feedback: { color: colors.success, fontSize: 13, fontWeight: "700" }, error: { color: colors.error, fontSize: 13, lineHeight: 18 },
});
