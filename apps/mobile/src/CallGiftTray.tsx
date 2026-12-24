import { Ionicons } from "@expo/vector-icons";
import type { AuthSession } from "@uokay/contracts";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LocalizedText as Text } from "./localization";
import { callGiftItems, parsePendingCallGift, validCallGiftReceipt, type CallGiftCatalog, type CallGiftCode, type CallGiftReceipt, type PendingCallGift } from "./call-gifts";
import { getCallGiftCatalog, getCallGifts, sendCallGift } from "./services/api";
import { colors, sizes } from "./theme";

export function CallGiftTray({ session, callId, peerId, balance, onBalanceChanged }: { session: AuthSession; callId: string; peerId: string; balance: number | null; onBalanceChanged: () => void }) {
  const [catalog, setCatalog] = useState<CallGiftCatalog | null>(null);
  const [receipts, setReceipts] = useState<CallGiftReceipt[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingCallGift | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const sessionRef = useRef(session); sessionRef.current = session;
  const refreshRef = useRef(onBalanceChanged); refreshRef.current = onBalanceChanged;
  const mounted = useRef(false);
  const lock = useRef(false);
  const pendingRef = useRef<PendingCallGift | null>(null);
  const newestRef = useRef<string | null>(null);
  const storageKey = "call-gift-pending-" + session.user.id + "-" + callId;
  const items = callGiftItems(catalog);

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
        setCatalog(next);
        if (!activeCatalog) { setOpen(false); return; }
        const rows = await getCallGifts(sessionRef.current, callId);
        if (!alive) return;
        const safe = (Array.isArray(rows) ? rows : []).filter(row => validCallGiftReceipt(row, callId, session.user.id, peerId));
        setReceipts(safe);
        const newest = safe[0]?.id ?? null;
        if (newest && newest !== newestRef.current) { newestRef.current = newest; refreshRef.current(); }
      } catch { if (alive) { setCatalog(null); setOpen(false); } }
      finally { fetching = false; }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => { mounted.current = false; alive = false; clearInterval(timer); };
  }, [session.user.id, callId, peerId, storageKey]);

  async function send(code: CallGiftCode) {
    const item = items.find(value => value.code === code);
    if (lock.current || !storageReady || !item || !mounted.current || (pendingRef.current && pendingRef.current.giftCode !== code)) return;
    if (!pendingRef.current && (balance === null || balance < item.credits)) return;
    lock.current = true; setBusy(true); setError(""); setFeedback("");
    const gift = pendingRef.current ?? { recipientId: peerId, giftCode: code, idempotencyKey: randomUUID() };
    try {
      // The same exact key and payload survive uncertain network or navigation.
      if (!pendingRef.current) {
        await SecureStore.setItemAsync(storageKey, JSON.stringify(gift));
        if (!mounted.current) return;
        pendingRef.current = gift; setPending(gift);
      }
      const receipt = await sendCallGift(sessionRef.current, callId, gift);
      if (!validCallGiftReceipt(receipt, callId, session.user.id, peerId) || receipt.senderId !== session.user.id || receipt.giftCode !== code) throw new Error("Gift receipt could not be verified.");
      if (mounted.current) {
        setReceipts(current => [receipt, ...current.filter(row => row.id !== receipt.id)].slice(0,30));
        setFeedback("Gift sent: " + item.label + " · " + receipt.senderPoints + " UCoins.");
        refreshRef.current();
      }
      // Clear only after verified server receipt, not on timeout or retry409.
      try { await SecureStore.deleteItemAsync(storageKey); }
      catch { if (mounted.current) setError("Gift confirmed. Retry this same gift to clear the local retry record."); return; }
      if (!mounted.current) return;
      pendingRef.current = null; setPending(null);
    } catch {
      if (mounted.current) setError(pendingRef.current ? "Gift not confirmed. Retry the same gift." : "Could not safely prepare the gift. Try again.");
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }

  if (items.length === 0) return null;
  const latest = receipts[0];
  return <View style={styles.line}>
    <Pressable testID="call-gifts-open" accessibilityRole="button" onPress={() => setOpen(true)} style={styles.giftButton}><Ionicons name="gift-outline" size={20} color={colors.primaryButton}/><Text style={styles.giftText}>Gifts</Text></Pressable>
    {latest ? <Text accessibilityLiveRegion="polite" numberOfLines={2} style={styles.latest}>{latest.senderId === session.user.id ? "Sent " + latest.senderPoints : "Received " + latest.recipientPoints} UCoins · {latest.giftCode === "heart" ? "❤️" : "👏"}</Text> : null}
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={styles.overlay}><View accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.heading}><Text accessibilityRole="header" style={styles.title}>Send a gift</Text><Pressable accessibilityRole="button" accessibilityLabel="Close gifts" onPress={() => setOpen(false)} style={styles.close}><Ionicons name="close" size={23} color={colors.textPrimary}/></Pressable></View>
        <Text style={styles.caption}>Balance: {balance === null ? "Unavailable" : balance.toLocaleString()} UCoins · Gifts have no cash value or withdrawal.</Text>
        <View style={styles.choices}>{items.map(item => {
          const disabled = busy || !storageReady || (pending !== null ? pending.giftCode !== item.code : balance === null || balance < item.credits);
          return <Pressable key={item.code} testID={"call-gift-"+item.code} accessibilityRole="button" accessibilityLabel={(pending?.giftCode === item.code ? "Retry " : "Send ")+item.label+" for "+item.credits+" UCoins"} accessibilityState={{disabled}} disabled={disabled} onPress={() => void send(item.code)} style={[styles.choice, disabled && styles.disabled]}><Text style={styles.emoji}>{item.emoji}</Text><Text style={styles.choiceLabel}>{item.label}</Text><Text style={styles.cost}>{item.credits} UCoins</Text>{pending?.giftCode === item.code ? <Text style={styles.caption}>Retry gift</Text> : null}</Pressable>;
        })}</View>
        {busy || (!storageReady && !error) ? <ActivityIndicator color={colors.primaryButton}/> : null}
        {feedback ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View></SafeAreaView>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  line:{width:"100%",flexDirection:"row",alignItems:"center",gap:8},
  giftButton:{minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:14,borderRadius:24,backgroundColor:colors.pinkSurface,borderWidth:1,borderColor:colors.pinkBorder},giftText:{color:colors.primaryButton,fontWeight:"800",fontSize:13},
  latest:{flex:1,color:colors.textSecondary,fontSize:12,fontWeight:"700"},
  overlay:{flex:1,justifyContent:"flex-end",alignItems:"center",backgroundColor:colors.scrim},
  sheet:{width:"100%",maxWidth:520,padding:20,gap:12,borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:colors.white},
  heading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},title:{color:colors.textPrimary,fontSize:20,fontWeight:"800"},close:{width:sizes.touchTarget,height:sizes.touchTarget,alignItems:"center",justifyContent:"center"},
  caption:{fontSize:12,color:colors.textSecondary,lineHeight:17},choices:{flexDirection:"row",gap:10},choice:{flex:1,minHeight:88,borderRadius:18,borderWidth:1,borderColor:colors.pinkBorder,backgroundColor:colors.pinkSurface,alignItems:"center",justifyContent:"center",padding:8,gap:4},emoji:{fontSize:32},choiceLabel:{fontSize:14,color:colors.textPrimary,fontWeight:"800"},cost:{fontSize:13,color:colors.primaryPressed,fontWeight:"800"},disabled:{opacity:0.55},feedback:{color:colors.success,fontSize:13,fontWeight:"700"},error:{color:colors.error,fontSize:13,lineHeight:18}
});

