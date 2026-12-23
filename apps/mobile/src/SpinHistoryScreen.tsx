import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable as NativePressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { SpinTopBar } from "./SpinTopBar";
import { colors, sizes } from "./theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type SpinHistoryItem = {
  id: string;
  credits: number;
  claimedAt: string;
  rewardId?: string | null;
  configurationVersion?: number | string | null;
  source?: string | null;
  status?: string | null;
};

export type SpinHistoryScreenProps = {
  items: SpinHistoryItem[];
  loading: boolean;
  balance?: number;
  error?: string;
  onRefresh: () => void;
  onRetry: () => void;
  onBack: () => void;
  onRules: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
};

export function SpinHistoryScreen({ items, loading, balance, error = "", onRefresh, onRetry, onBack, onRules, hasMore = false, loadingMore = false, onLoadMore }: SpinHistoryScreenProps) {
  const [selectedItem, setSelectedItem] = useState<SpinHistoryItem | null>(null);
  const renderItem = useCallback(({ item }: { item: SpinHistoryItem }) => <SpinHistoryRow item={item} onPress={() => setSelectedItem(item)} />, []);
  const listEmpty = useMemo(() => {
    if (loading) return <View style={styles.state}><ActivityIndicator color={colors.primaryButton} /><Text accessibilityLiveRegion="polite" style={styles.stateTitle}>Loading your spin history…</Text></View>;
    if (error) return <View style={styles.state}><View style={styles.stateIcon}><Ionicons name="alert-circle-outline" size={24} color={colors.error} /></View><Text accessibilityRole="alert" style={styles.stateTitle}>Spin history could not load</Text><Text style={styles.stateCopy}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}><Ionicons name="refresh-outline" size={16} color={colors.primaryButton} /><Text style={styles.retryText}>Try again</Text></Pressable></View>;
    return <View style={styles.state}><View style={styles.stateIcon}><Ionicons name="sparkles-outline" size={24} color={colors.primaryButton} /></View><Text style={styles.stateTitle}>No spins yet</Text><Text style={styles.stateCopy}>Your claimed spin rewards will appear here.</Text></View>;
  }, [loading, error, onRetry]);

  return <View style={styles.root}>
    <View style={styles.topBar}><SpinTopBar balance={balance} onBack={onBack} onRules={onRules} /></View>
    <View style={styles.titleBlock}><Text accessibilityRole="header" style={styles.title}>Spin History</Text><Text style={styles.subtitle}>Your rewards and outcomes</Text></View>

    {error && items.length > 0 ? <View style={styles.inlineError}><Text accessibilityRole="alert" style={styles.inlineErrorText}>{error}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.inlineRetry}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}
    <FlatList
      accessibilityLabel="Spin history list"
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      contentContainerStyle={[styles.listContent, items.length === 0 && styles.emptyListContent]}
      ItemSeparatorComponent={HistorySeparator}
      ListEmptyComponent={listEmpty}
      ListHeaderComponent={items.length ? <View style={styles.listHeading}><View><Text style={styles.listTitle}>Reward activity</Text><Text style={styles.listCaption}>{items.length} {items.length === 1 ? "claim" : "claims"}</Text></View><View style={styles.demoPill}><View style={styles.demoDot} /><Text style={styles.demoPillText}>DEMO</Text></View></View> : undefined}
      ListFooterComponent={loadingMore ? <View style={styles.footer}><ActivityIndicator color={colors.primaryButton} /></View> : hasMore ? <Pressable accessibilityRole="button" onPress={onLoadMore} style={styles.loadMore}><Text style={styles.retryText}>Load more</Text></Pressable> : undefined}
      refreshControl={<RefreshControl refreshing={loading && items.length > 0} onRefresh={onRefresh} tintColor={colors.primaryButton} colors={[colors.primaryButton]} />}
      onEndReached={hasMore && !loadingMore ? onLoadMore : undefined}
      onEndReachedThreshold={0.4}
      showsVerticalScrollIndicator={false}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={7}
      removeClippedSubviews
    />
    <SpinTransactionDetailSheet item={selectedItem} onClose={() => setSelectedItem(null)} />
  </View>;
}

function SpinHistoryRow({ item, onPress }: { item: SpinHistoryItem; onPress: () => void }) {
  const date = new Date(item.claimedAt);
  const claimedAt = Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return <Pressable accessibilityRole="button" accessibilityLabel={`Spin transaction details, ${item.credits > 0 ? `${item.credits} UCoins` : "zero UCoins"}, ${claimedAt}`} onPress={onPress} style={styles.row}>
    <View style={styles.rewardIcon}><Text style={styles.coinMark}>U</Text></View>
    <View style={styles.rowContent}><Text style={styles.rewardTitle}>{item.credits > 0 ? "Spin reward" : "Better luck next time"}</Text><Text style={styles.claimedAt}>{claimedAt}</Text><View style={styles.creditGranted}><Ionicons name={item.credits > 0 ? "checkmark-circle" : "information-circle"} size={12} color={item.credits > 0 ? colors.success : colors.textMuted} /><Text style={[styles.creditGrantedText, item.credits === 0 && styles.zeroHistoryText]}>{item.credits > 0 ? "Added to demo balance" : "No UCoins awarded"}</Text></View></View>
    <View style={styles.creditValue}><Text style={[styles.creditNumber, item.credits === 0 && styles.zeroHistoryNumber]}>{item.credits > 0 ? `+${item.credits}` : "0"}</Text><Text style={styles.creditUnit}>DEMO UCOINS</Text></View>
    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
  </Pressable>;
}

function SpinTransactionDetailSheet({ item, onClose }: { item: SpinHistoryItem | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const claimedAt = item ? new Date(item.claimedAt) : null;
  const date = claimedAt && !Number.isNaN(claimedAt.getTime()) ? claimedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Unavailable";
  const outcome = item ? item.credits > 0 ? `${item.credits} UCoins` : "Better Luck Next Time · 0 UCoins" : "";
  if (!item) return null;
  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.modalRoot}>
      <NativePressable accessibilityRole="button" accessibilityLabel="Close transaction details" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom + 16) }]}>
        <View style={styles.sheetHandle} />
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.detailIcon}><Ionicons name="receipt-outline" size={21} color={colors.primaryButton} /></View>
          <Text accessibilityRole="header" style={styles.sheetTitle}>Spin transaction</Text>
          <Text style={styles.detailOutcome}>{outcome}</Text>
          <DetailRow label="Support reference" value={item.id} />
          <DetailRow label="Outcome" value={outcome} />
          <DetailRow label="Date" value={date} />
          <DetailRow label="Source" value={item.source === "REWARDED_AD" ? "Verified rewarded ad" : item.source === "DAILY_FREE" ? "Daily free spin" : "Unavailable"} />
          <DetailRow label="Status" value={item.status ?? "Unavailable"} />
          <Text style={styles.transactionDisclosure}>DEMO UCOINS · NO CASH VALUE</Text>
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.sheetButton}><Text style={styles.sheetButtonText}>Done</Text></Pressable>
      </View>
    </View>
  </Modal>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue} numberOfLines={2}>{value}</Text></View>;
}

function HistorySeparator() {
  return <View style={styles.separator} />;
}

export function SpinHistoryInfoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.modalRoot}>
      <NativePressable accessibilityRole="button" accessibilityLabel="Close reward information" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom + 16) }]}>
        <View style={styles.sheetHandle} />
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.sheetIcon}><Ionicons name="information-circle-outline" size={21} color={colors.primaryButton} /></View>
          <Text accessibilityRole="header" style={styles.sheetTitle}>About spin rewards</Text>
          <Text style={styles.sheetCopy}>Spin rewards in this local demo are UCoins with no cash value. Winning is not guaranteed, and any UCoins you win are added to your balance.</Text>
          <View style={styles.ruleCard}><View style={styles.ruleIcon}><Ionicons name="stats-chart-outline" size={17} color={colors.primaryButton} /></View><Text style={styles.ruleText}>Each reward’s chance is shown beside the wheel.</Text></View>
          <View style={styles.ruleCard}><View style={styles.ruleIcon}><Ionicons name="time-outline" size={17} color={colors.primaryButton} /></View><Text style={styles.ruleText}>Your next available spin appears after the current cooldown ends.</Text></View>
          <View style={styles.ruleCard}><View style={styles.ruleIcon}><Ionicons name="shield-checkmark-outline" size={17} color={colors.primaryButton} /></View><Text style={styles.ruleText}>Demo UCoins have no cash value and cannot be purchased or redeemed.</Text></View>
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.sheetButton}><Text style={styles.sheetButtonText}>Got it</Text></Pressable>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%", backgroundColor: colors.background },
  topBar: { paddingHorizontal: 18, paddingTop: 8 },
  titleBlock: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 3 },
  header: { width: "100%", minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  backButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.background },
  headerTitleWrap: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: "800" },
  subtitle: { color: colors.textMuted, fontSize: 11 },
  infoButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.pinkSurface },
  pressed: { opacity: 0.72 },
  listContent: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 30 },
  emptyListContent: { justifyContent: "center" },
  footer: { alignItems: "center", paddingVertical: 18 },
  loadMore: { minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", marginTop: 8, borderRadius: 12, backgroundColor: colors.surface },
  listHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  listTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  listCaption: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  demoPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20, backgroundColor: colors.pinkSurface },
  demoDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  demoPillText: { color: colors.primaryButton, fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  row: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  rewardIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 21, backgroundColor: colors.coins },
  coinMark: { color: colors.coinText, fontSize: 23, fontWeight: "900", fontStyle: "italic" },
  rowContent: { flex: 1, minWidth: 0, gap: 4 },
  rewardTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  claimedAt: { color: colors.textMuted, fontSize: 10 },
  creditValue: { alignItems: "flex-end", gap: 3 },
  creditNumber: { color: colors.success, fontSize: 15, fontWeight: "900" },
  creditUnit: { color: colors.textMuted, fontSize: 8, fontWeight: "800", letterSpacing: 0.3 },
  creditGranted: { flexDirection: "row", alignItems: "center", gap: 4 },
  creditGrantedText: { color: colors.success, fontSize: 9, fontWeight: "700" },
  zeroHistoryText: { color: colors.textMuted },
  zeroHistoryNumber: { color: colors.textMuted },
  separator: { height: 9 },
  state: { minHeight: 220, alignItems: "center", justifyContent: "center", gap: 9, padding: 24 },
  stateIcon: { width: 50, height: 50, alignItems: "center", justifyContent: "center", borderRadius: 17, backgroundColor: colors.pinkSurface },
  stateTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "800", textAlign: "center" },
  stateCopy: { maxWidth: 280, color: colors.textMuted, fontSize: 11, lineHeight: 17, textAlign: "center" },
  retryButton: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface },
  retryText: { color: colors.primaryButton, fontSize: 11, fontWeight: "800" },
  inlineError: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 18, marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: colors.errorSurface, borderWidth: 1, borderColor: colors.errorBorder },
  inlineErrorText: { flex: 1, color: colors.error, fontSize: 10 },
  inlineRetry: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 8 },
  modalRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: { alignItems: "center", gap: 12, maxHeight: "90%", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.surface },
  sheetScroll: { width: "100%", flexShrink: 1 },
  sheetScrollContent: { alignItems: "center", gap: 12, paddingBottom: 2 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 3 },
  sheetIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pinkSurface },
  sheetTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800" },
  sheetCopy: { maxWidth: 350, color: colors.textSecondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
  ruleCard: { width: "100%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: 9, padding: 9, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  ruleIcon: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.pinkSurface },
  ruleText: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  sheetButton: { width: "100%", minHeight: 46, alignItems: "center", justifyContent: "center", marginTop: 3, borderRadius: 14, backgroundColor: colors.primaryButton },
  sheetButtonText: { color: colors.white, fontSize: 13, fontWeight: "800" },
  detailIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.pinkSurface },
  detailOutcome: { color: colors.primaryButton, fontSize: 17, fontWeight: "900" },
  detailRow: { width: "100%", minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border },
  detailLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  detailValue: { flex: 1, color: colors.textPrimary, fontSize: 11, fontWeight: "800", textAlign: "right" },
  transactionDisclosure: { color: colors.textMuted, fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
});
