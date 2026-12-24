import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoPlayer, VideoView } from "expo-video";
import type { QaSpinVideoSource } from "./services/api";
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { colors } from "./theme";

type Props = { source: QaSpinVideoSource; saving: boolean; completionFailed: boolean; error: string; onComplete: () => void; onRetryCompletion: () => void; onCancel: (reason?: "closed" | "error" | "background") => void };

export function QaSpinVideoPlayer({ source, saving, completionFailed, error, onComplete, onRetryCompletion, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(source, next => {
    next.loop = false;
    next.muted = false;
    next.staysActiveInBackground = false;
  });
  const settled = useRef(false);
  const callbacks = useRef({ onComplete, onCancel });
  callbacks.current = { onComplete, onCancel };

  useEffect(() => {
    const pauseSafely = () => { try { player.pause(); } catch { /* native object may already have been released */ } };
    const finish = () => {
      if (settled.current) return;
      settled.current = true;
      pauseSafely();
      callbacks.current.onComplete();
    };
    const cancel = (reason: "error" | "background") => {
      if (settled.current) return;
      settled.current = true;
      pauseSafely();
      callbacks.current.onCancel(reason);
    };
    const ended = player.addListener("playToEnd", finish);
    const failed = player.addListener("statusChange", event => {
      if (event.status === "error") cancel("error");
    });
    const appState = AppState.addEventListener("change", state => {
      if (state !== "active") cancel("background");
    });
    player.play();
    return () => {
      ended.remove();
      failed.remove();
      appState.remove();
      pauseSafely();
    };
  }, [player]);

  function close() {
    if (saving) return;
    settled.current = true;
    try { player.pause(); } catch { /* native player may have been released */ }
    onCancel("closed");
  }
  return <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={close}>
    <View style={[styles.page,{paddingTop:Math.max(12,insets.top+8),paddingBottom:Math.max(20,insets.bottom+8)}]}>
      <View style={styles.header}>
        <Pressable testID="watch-video-close" accessibilityRole="button" accessibilityLabel="Close video" accessibilityState={{disabled:saving}} disabled={saving} onPress={close} style={styles.close}><Ionicons name="close" size={26} color={colors.textPrimary} /></Pressable>
        <Text accessibilityRole="header" style={styles.title}>Watch Video</Text>
        <View style={styles.closeSpacer}/>
      </View>
      <View style={styles.content}>
        <Text style={styles.detail}>Watch the whole video to receive a spin. Leaving early will not count.</Text>
        <VideoView player={player} style={styles.video} nativeControls={false} allowsPictureInPicture={false} contentFit="contain" />
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {saving ? <View style={styles.saving}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.detail}>Finishing.</Text></View> : completionFailed ? <Pressable accessibilityRole="button" onPress={onRetryCompletion} style={styles.cancel}><Text style={styles.cancelText}>Retry completion</Text></Pressable> : null}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: 12, paddingHorizontal: 20, backgroundColor: colors.white },
  header: { flexDirection:"row", alignItems:"center", justifyContent:"space-between", minHeight:48, gap:8 },
  close: { width:48,height:48,alignItems:"center",justifyContent:"center",borderRadius:24,backgroundColor:colors.pinkSurface },
  closeSpacer: { width:48 },
  content: { flex:1,justifyContent:"center",gap:16 },
  title: { flex:1, color: colors.textPrimary, fontSize: 25, fontWeight: "900", textAlign: "center" },
  detail: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  video: { width: "100%", height: 250, backgroundColor: colors.textPrimary },
  error: { color: colors.error, textAlign: "center", fontSize: 14 },
  saving: { minHeight: 48, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  cancel: { minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  cancelText: { color: colors.textPrimary, fontWeight: "800" },
});
