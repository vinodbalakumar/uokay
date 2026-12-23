import { useVideoPlayer, VideoView } from "expo-video";
import type { QaSpinVideoSource } from "./services/api";
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { colors } from "./theme";

type Props = { source: QaSpinVideoSource; saving: boolean; error: string; onComplete: () => void; onCancel: () => void };

export function QaSpinVideoPlayer({ source, saving, error, onComplete, onCancel }: Props) {
  const player = useVideoPlayer(source, next => {
    next.loop = false;
    next.muted = false;
    next.staysActiveInBackground = false;
  });
  const settled = useRef(false);
  const callbacks = useRef({ onComplete, onCancel });
  callbacks.current = { onComplete, onCancel };

  useEffect(() => {
    const finish = () => {
      if (settled.current) return;
      settled.current = true;
      player.pause();
      callbacks.current.onComplete();
    };
    const cancel = () => {
      if (settled.current) return;
      settled.current = true;
      player.pause();
      callbacks.current.onCancel();
    };
    const ended = player.addListener("playToEnd", finish);
    const failed = player.addListener("statusChange", event => {
      if (event.status === "error") cancel();
    });
    const appState = AppState.addEventListener("change", state => {
      if (state !== "active") cancel();
    });
    player.play();
    return () => {
      ended.remove();
      failed.remove();
      appState.remove();
      player.pause();
    };
  }, [player]);

  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={saving ? undefined : onCancel}>
    <View style={styles.page}>
      <Text style={styles.title}>Watch Video</Text>
      <Text style={styles.detail}>Watch the whole video to receive a spin. Leaving early will not count.</Text>
      <VideoView player={player} style={styles.video} nativeControls={false} allowsPictureInPicture={false} contentFit="contain" />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      {saving ? <View style={styles.saving}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.detail}>Finishing…</Text></View> : <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancel}><Text style={styles.cancelText}>Close video</Text></Pressable>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: "center", gap: 16, paddingHorizontal: 20, paddingVertical: 30, backgroundColor: colors.white },
  title: { color: colors.textPrimary, fontSize: 25, fontWeight: "900", textAlign: "center" },
  detail: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  video: { width: "100%", height: 250, backgroundColor: colors.textPrimary },
  error: { color: colors.error, textAlign: "center", fontSize: 14 },
  saving: { minHeight: 48, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  cancel: { minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  cancelText: { color: colors.textPrimary, fontWeight: "800" },
});
