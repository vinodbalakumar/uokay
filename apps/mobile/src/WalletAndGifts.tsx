import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, DemoWalletView, RoomGift as RoomGiftView, RoomParticipant, VirtualGiftCatalogItem } from "@uokay/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { ApiRequestError, getDemoWallet, getRoomGiftCatalog, getRoomGifts, grantDemoWalletCredits, sendVirtualRoomGift } from "./services/api";
import { colors, sizes } from "./theme";

export function WalletPanel({ session }: { session: AuthSession }) {
  const [wallet, setWallet] = useState<DemoWalletView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try { setWallet(await getDemoWallet(session)); setError(""); }
    catch (cause) { setError("Could not load your UCoin balance."); }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function claim() {
    setBusy(true); setError("");
    try { setWallet(await grantDemoWalletCredits(session)); }
    catch (cause) { setError("Could not claim UCoins."); }
    finally { setBusy(false); }
  }

  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="wallet-outline" size={20} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.title}>UCoin balance</Text><Text style={styles.caption}>UCOINS · NO CASH VALUE</Text></View><Text style={styles.balance}>{wallet?.balance ?? "—"}</Text></View>
    <Text style={styles.note}>Your current UCoins are nonredeemable app credits with no cash value.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <View style={styles.entries}>
      <Text style={styles.title}>Recharge UCoins</Text>
      <Text style={styles.note}>Recharge is unavailable right now. No payments can be made.</Text>
      <Button label="Recharge unavailable" icon="lock-closed-outline" disabled={true} loading={false} onPress={() => undefined} />
    </View>
    {wallet?.grantAvailable ? <Button label="Claim 100 UCoins" icon="sparkles-outline" disabled={busy} onPress={() => void claim()} loading={busy} /> : null}
    {wallet && wallet.entries.length > 0 ? <View style={styles.entries}>{wallet.entries.slice(0, 5).map((entry) => <View key={entry.id} style={styles.entry}><Text style={styles.entryLabel}>{ucoinActivityLabel(entry.reason)}</Text><Text style={[styles.entryValue, entry.direction === "DEBIT" && styles.debit]}>{entry.direction === "CREDIT" ? "+" : "−"}{entry.credits}</Text></View>)}</View> : null}
  </View>;
}

export function RoomGifts({ session, roomId, participants, isMember, roomLive }: { session: AuthSession; roomId: string; participants: RoomParticipant[]; isMember: boolean; roomLive: boolean }) {
  const [wallet, setWallet] = useState<DemoWalletView | null>(null);
  const [catalog, setCatalog] = useState<VirtualGiftCatalogItem[]>([]);
  const [gifts, setGifts] = useState<RoomGiftView[]>([]);
  const [recipientId, setRecipientId] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingKey = useRef("");
  const fetching = useRef(false);
  const recipients = participants.filter((participant) => participant.user.id !== session.user.id);
  const selectedGift = catalog.find((gift) => gift.code === giftCode) ?? null;

  const refresh = useCallback(async () => {
    if (!isMember || !roomLive || fetching.current) return;
    fetching.current = true;
    try {
      const [nextWallet, nextCatalog, nextGifts] = await Promise.all([getDemoWallet(session), getRoomGiftCatalog(session, roomId), getRoomGifts(session, roomId)]);
      setWallet(nextWallet); setCatalog(nextCatalog); setGifts(nextGifts); setError("");
      setGiftCode((current) => current || nextCatalog[0]?.code || "");
    } catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : "Could not refresh room gifts."); }
    finally { fetching.current = false; }
  }, [session, roomId, isMember, roomLive]);

  useEffect(() => {
    void refresh();
    if (!isMember || !roomLive) return;
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh, isMember, roomLive]);

  async function claim() {
    setBusy(true); setError("");
    try { setWallet(await grantDemoWalletCredits(session)); }
    catch (cause) { setError("Could not claim UCoins."); }
    finally { setBusy(false); }
  }

  async function send(recipient: RoomParticipant) {
    if (!selectedGift || busy || (wallet?.balance ?? 0) < selectedGift.credits) return;
    if (!pendingKey.current) pendingKey.current = makeIdempotencyKey();
    setBusy(true); setError("");
    try {
      await sendVirtualRoomGift(session, roomId, { recipientId: recipient.user.id, giftCode: selectedGift.code, idempotencyKey: pendingKey.current });
      pendingKey.current = "";
      await refresh();
    } catch (cause) { setError("Could not send the gift. Try again."); }
    finally { setBusy(false); }
  }

  if (!isMember || !roomLive) return null;
  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="gift-outline" size={20} color={colors.accent} /></View><View style={{ flex: 1 }}><Text style={styles.title}>Room gifts</Text><Text style={styles.caption}>UCOINS · NO CASH VALUE</Text></View><Text style={styles.balance}>{wallet?.balance ?? "—"}</Text></View>
    <Text style={styles.note}>Gifts use nonredeemable UCoins. Recipients cannot cash out these gifts.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {wallet?.grantAvailable ? <Button label="Claim 100 UCoins" icon="sparkles-outline" disabled={busy} loading={busy} onPress={() => void claim()} /> : null}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.giftChoices}>{catalog.map((gift) => <Pressable key={gift.code} accessibilityRole="button" accessibilityState={{ selected: gift.code === giftCode }} onPress={() => setGiftCode(gift.code)} style={[styles.giftChoice, gift.code === giftCode && styles.selected]}><Text style={styles.giftEmoji}>{gift.emoji}</Text><Text style={styles.giftLabel}>{gift.label}</Text><Text style={styles.giftPrice}>{gift.credits} UCoins</Text></Pressable>)}</ScrollView>
    <Text style={styles.caption}>Choose a room member</Text>
    {recipients.length === 0 ? <Text style={styles.note}>Another active member must join before you can send a gift.</Text> : recipients.map((recipient) => <View key={recipient.user.id} style={styles.recipient}><View style={{ flex: 1 }}><Text style={styles.name}>{recipient.user.nickname}</Text><Text style={styles.caption}>{recipient.role.toLowerCase()}</Text></View><Button label={`Send ${selectedGift?.emoji ?? "gift"}`} icon="send-outline" disabled={busy || !selectedGift || (wallet?.balance ?? 0) < (selectedGift?.credits ?? 0)} loading={busy} onPress={() => void send(recipient)} /></View>)}
    {wallet && selectedGift && wallet.balance < selectedGift.credits ? <Text style={styles.note}>Not enough UCoins for this gift.</Text> : null}
    {gifts.length > 0 ? <View style={styles.entries}><Text style={styles.caption}>Recent room gifts</Text>{gifts.slice(0, 8).map((gift) => <View key={gift.id} style={styles.entry}><Text style={styles.entryLabel}>{gift.senderId === session.user.id ? "You" : gift.senderNickname} sent {gift.giftLabel} to {gift.recipientId === session.user.id ? "you" : gift.recipientNickname}</Text><Text style={styles.entryValue}>{gift.credits}</Text></View>)}</View> : null}
  </View>;
}

function ucoinActivityLabel(reason: string) {
  if(reason.startsWith("QA_TEST_COIN_PURCHASE:")) return "Previous test credit";
  switch (reason) {
    case "LOCAL_DEMO_GRANT": return "Promotional UCoins";
    case "SPIN_REWARD": return "Spin reward";
    case "VIRTUAL_GIFT_SENT": return "Gift sent";
    case "VIRTUAL_GIFT_RECEIVED": return "Gift received";
    default: return "UCoin activity";
  }
}

function Button({ label, icon, disabled, loading, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; loading: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || loading }} disabled={disabled || loading} onPress={onPress} style={[styles.button, (disabled || loading) && styles.dim]}>{loading ? <ActivityIndicator size="small" color={colors.textPrimary} /> : <Ionicons name={icon} size={15} color={colors.textPrimary} />}<Text style={styles.buttonText}>{label}</Text></Pressable>;
}

function makeIdempotencyKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-${Math.random().toString(36).slice(2, 14)}`;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2 },
  balance: { color: colors.primaryButton, fontSize: 21, fontWeight: "900" },
  note: { color: colors.textMuted, fontSize: 10, lineHeight: 15 },
  error: { color: colors.error, fontSize: 11 },
  entries: { borderTopWidth: 1, borderColor: colors.border, paddingTop: 9, gap: 7 },
  entry: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9 },
  entryLabel: { flex: 1, color: colors.textSecondary, fontSize: 10, textTransform: "capitalize" },
  entryValue: { color: colors.success, fontSize: 11, fontWeight: "900" },
  debit: { color: colors.error },
  button: { minHeight: sizes.button.minHeight, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 11, backgroundColor: colors.primary, paddingHorizontal: 11, paddingVertical: 8 },
  buttonText: { color: colors.textPrimary, fontSize: 10, fontWeight: "800" },
  dim: { opacity: 0.45 },
  giftChoices: { gap: 8, paddingVertical: 3 },
  giftChoice: { minWidth: 76, minHeight: 76, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, padding: 8 },
  selected: { borderColor: colors.primaryButton, backgroundColor: colors.pinkSurface },
  giftEmoji: { fontSize: 21 },
  giftLabel: { color: colors.textPrimary, fontSize: 10, fontWeight: "800", marginTop: 3 },
  giftPrice: { color: colors.textMuted, fontSize: 9, marginTop: 2 },
  recipient: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
});
