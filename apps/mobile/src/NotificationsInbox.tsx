import { Ionicons } from "@expo/vector-icons";
import type { NotificationView } from "@uokay/contracts";
import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { colors } from "./theme";

export interface NotificationsInboxProps {
  notifications: NotificationView[];
  loading: boolean;
  error?: string;
  updating?: boolean;
  onRefresh: () => void;
  onMarkRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onOpen?: (notification: NotificationView) => void;
}

export function NotificationsInbox({
  notifications,
  loading,
  error = "",
  updating = false,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onOpen,
}: NotificationsInboxProps) {
  const unreadCount = notifications.filter((item) => item.readAt === null).length;

  return <View style={styles.card}>
    <View style={styles.header}>
      <View style={styles.icon}><Ionicons name="notifications-outline" size={18} color={colors.primaryButton} /></View>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>Notifications</Text>
        <Text style={styles.caption}>{unreadCount ? `${unreadCount} UNREAD` : "YOUR LATEST UPDATES"}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Refresh notifications"
        accessibilityState={{ disabled: loading || updating }}
        disabled={loading || updating}
        hitSlop={8}
        onPress={onRefresh}
        style={styles.iconButton}
      >
        <Ionicons name="refresh-outline" size={18} color={colors.primaryButton} />
      </Pressable>
    </View>

    {unreadCount > 0 ? <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: updating }}
      disabled={updating}
      onPress={onMarkAllRead}
      style={({ pressed }) => [styles.markAll, pressed && styles.pressed, updating && styles.disabled]}
    >
      {updating ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="checkmark-done-outline" size={16} color={colors.primaryButton} />}
      <Text style={styles.markAllText}>Mark all as read</Text>
    </Pressable> : null}

    {error ? <View style={styles.state}>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={onRefresh} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View> : loading && notifications.length === 0 ? <View style={styles.state}>
      <ActivityIndicator color={colors.primaryButton} />
      <Text accessibilityLiveRegion="polite" style={styles.stateText}>Loading notifications…</Text>
    </View> : notifications.length === 0 ? <View style={styles.state}>
      <Ionicons name="checkmark-circle-outline" size={24} color={colors.primaryButton} />
      <Text style={styles.stateText}>You're all caught up.</Text>
      <Text style={styles.stateHint}>Friend, message and favourite updates appear here.</Text>
    </View> : <View style={styles.list}>
      {notifications.map((item) => <NotificationRow
        key={item.id}
        notification={item}
        disabled={updating}
        onMarkRead={() => onMarkRead(item.id)}
        onOpen={onOpen ? () => onOpen(item) : undefined}
      />)}
    </View>}
  </View>;
}

function NotificationRow({ notification, disabled, onMarkRead, onOpen }: { notification: NotificationView; disabled: boolean; onMarkRead: () => void; onOpen?: () => void }) {
  const unread = notification.readAt === null;
  const date = new Date(notification.createdAt);
  const time = Number.isNaN(date.getTime()) ? "Recently" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const icon = notification.kind === "FAVOURITE_AVAILABLE" ? "heart-outline" : notification.kind === "FRIEND_REQUEST" ? "person-add-outline" : notification.kind === "DIRECT_MESSAGE" ? "chatbubble-ellipses-outline" : "people-outline";

  return <View style={[styles.row, unread && styles.unreadRow]}>
    <View style={[styles.rowIcon, unread && styles.rowIconUnread]}>
      <Ionicons name={icon} size={17} color={unread ? colors.primaryButton : colors.textMuted} />
    </View>
    <Pressable
      accessibilityRole={onOpen && notification.kind === "FAVOURITE_AVAILABLE" ? "button" : undefined}
      accessibilityLabel={onOpen && notification.kind === "FAVOURITE_AVAILABLE" ? `${notification.title}. Open Favourites.` : undefined}
      disabled={!onOpen || notification.kind !== "FAVOURITE_AVAILABLE"}
      onPress={onOpen}
      style={styles.rowContent}
    >
      <View style={styles.titleLine}>
        <Text style={styles.rowTitle}>{notification.title}</Text>
        {unread ? <View accessibilityLabel="Unread" style={styles.unreadDot} /> : null}
      </View>
      <Text style={styles.body}>{notification.body}</Text>
      <Text style={styles.time}>{time}</Text>
    </Pressable>
    {unread ? <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mark ${notification.title} as read`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onMarkRead}
      style={[styles.readButton, disabled && styles.disabled]}
    >
      <Ionicons name="checkmark-outline" size={17} color={colors.primaryButton} />
    </Pressable> : <Ionicons accessibilityLabel="Read" name="checkmark-done-outline" size={16} color={colors.textMuted} />}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, gap: 10 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.pinkSurface, alignItems: "center", justifyContent: "center" },
  heading: { flex: 1 },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: "700", marginTop: 2 },
  iconButton: { minWidth: 36, minHeight: 36, borderRadius: 12, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  markAll: { alignSelf: "flex-end", minHeight: 34, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderRadius: 10 },
  markAllText: { color: colors.primaryButton, fontSize: 10, fontWeight: "800" },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  state: { alignItems: "center", justifyContent: "center", minHeight: 104, paddingVertical: 16, gap: 8 },
  stateText: { color: colors.textSecondary, fontSize: 11, fontWeight: "700", textAlign: "center" },
  stateHint: { color: colors.textMuted, fontSize: 10, textAlign: "center" },
  error: { color: colors.error, fontSize: 11, textAlign: "center" },
  retry: { minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 10 },
  retryText: { color: colors.primaryButton, fontSize: 10, fontWeight: "800" },
  list: { gap: 1 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, minHeight: 78, paddingHorizontal: 8, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border },
  unreadRow: { backgroundColor: colors.pinkSurface, borderRadius: 11, borderBottomColor: "transparent" },
  rowIcon: { width: 32, height: 32, borderRadius: 11, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  rowIconUnread: { backgroundColor: colors.pinkSurface },
  rowContent: { flex: 1, minWidth: 0, gap: 3 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowTitle: { flexShrink: 1, color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  body: { color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
  time: { color: colors.textMuted, fontSize: 9, marginTop: 2 },
  readButton: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
});
