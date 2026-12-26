import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { drawPromptIndex, promptCategories, type PromptCategory } from "./conversation-game";
import { colors, radius, sizes } from "./theme";
import { ConversationStarters } from "./ConversationStarters";

export function ConversationGames({ onBack }: { onBack: () => void }) {
  const [tool, setTool] = useState<"starters" | "game">("starters");
  const [categoryId, setCategoryId] = useState<PromptCategory>("warm-up");
  const [usedIndices, setUsedIndices] = useState<number[]>([]);
  const [promptIndex, setPromptIndex] = useState<number | null>(null);
  const category = promptCategories.find((item) => item.id === categoryId)!;

  function selectCategory(id: PromptCategory) {
    setCategoryId(id);
    setUsedIndices([]);
    setPromptIndex(null);
  }

  function drawNext() {
    const next = drawPromptIndex(usedIndices, category.prompts.length);
    setPromptIndex(next.index);
    setUsedIndices(next.usedIndices);
  }

  return <ScrollView contentContainerStyle={styles.page}>
    <Pressable accessibilityRole="button" accessibilityLabel="Back home" onPress={onBack} style={styles.back}><Text style={styles.backGlyph}>{"<"}</Text></Pressable>
    <View accessibilityRole="tablist" style={styles.toolTabs}>
      <Pressable accessibilityRole="tab" accessibilityState={{selected:tool==="starters"}} onPress={()=>setTool("starters")} style={[styles.toolTab,tool==="starters"&&styles.categorySelected]}><Text style={[styles.categoryText,tool==="starters"&&styles.categoryTextSelected]}>Conversation starters</Text></Pressable>
      <Pressable accessibilityRole="tab" accessibilityState={{selected:tool==="game"}} onPress={()=>setTool("game")} style={[styles.toolTab,tool==="game"&&styles.categorySelected]}><Text style={[styles.categoryText,tool==="game"&&styles.categoryTextSelected]}>Conversation game</Text></Pressable>
    </View>
    {tool === "starters" ? <ConversationStarters /> : <>
    <View style={styles.heading}><View style={styles.icon}><Ionicons name="sparkles-outline" size={22} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.eyebrow}>CONVERSATION GAME</Text><Text style={styles.title}>Pick a prompt.</Text></View></View>
    <Text style={styles.body}>Take turns answering. Pass on any card and keep the conversation comfortable for both of you.</Text>
    <View accessibilityRole="tablist" style={styles.categories}>{promptCategories.map((item) => <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: categoryId === item.id }} onPress={() => selectCategory(item.id)} style={[styles.category, categoryId === item.id && styles.categorySelected]}><Text style={[styles.categoryText, categoryId === item.id && styles.categoryTextSelected]}>{item.label}</Text></Pressable>)}</View>
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.cardOverline}>{category.label.toUpperCase()} · {promptIndex === null ? "READY WHEN YOU ARE" : `${usedIndices.length} OF ${category.prompts.length}`}</Text>
      <Text accessibilityRole="text" style={styles.prompt}>{promptIndex === null ? "A good conversation can start with one simple question." : category.prompts[promptIndex]}</Text>
      <View style={styles.cardFoot}><Ionicons name="chatbubbles-outline" size={19} color={colors.primaryButton} /><Text style={styles.cardHint}>No scores. No pressure. Just talk.</Text></View>
    </View>
    <Pressable accessibilityRole="button" onPress={drawNext} style={({ pressed }) => [styles.button, pressed && { opacity: 0.78 }]}><Ionicons name={promptIndex === null ? "play" : "shuffle-outline"} size={19} color={colors.textPrimary} /><Text style={styles.buttonText}>{promptIndex === null ? "Start a round" : "Next prompt"}</Text></Pressable>
    {promptIndex !== null && usedIndices.length === category.prompts.length ? <Text style={styles.roundNote}>You have seen every card in this set. Next starts a fresh round.</Text> : null}
    <View style={styles.localNotice}><Ionicons name="phone-portrait-outline" size={17} color={colors.primaryButton} /><Text style={styles.localText}>Local game · prompts stay on this device and are not sent to UOkay.</Text></View>
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 680, alignSelf: "center", padding: 22, paddingBottom: 36, gap: 18 },
  back: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "flex-start", justifyContent: "center" },
  backGlyph: { color: colors.textPrimary, fontSize: 26, lineHeight: 30, fontWeight: "400" },
  heading: { flexDirection: "row", alignItems: "center", gap: 13 },
  icon: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.pinkSurface },
  eyebrow: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  title: { color: colors.textPrimary, fontSize: 27, fontWeight: "800", marginTop: 2 },
  body: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  toolTabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  toolTab: { flexGrow: 1, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 9 },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  category: { borderRadius: 30, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 13, paddingVertical: 9 },
  categorySelected: { backgroundColor: colors.pinkSurface, borderColor: colors.primary },
  categoryText: { color: colors.textSecondary, fontSize: 12, fontWeight: "700" },
  categoryTextSelected: { color: colors.primaryButton },
  card: { minHeight: 260, justifyContent: "space-between", padding: 22, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.pinkSurface },
  cardOverline: { color: colors.primaryButton, fontSize: 10, fontWeight: "800", letterSpacing: 1.1 },
  prompt: { color: colors.textPrimary, fontSize: 24, lineHeight: 32, fontWeight: "700", marginVertical: 25 },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardHint: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  button: { minHeight: 52, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 9, borderRadius: 15, backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  roundNote: { color: colors.textMuted, fontSize: 12, textAlign: "center" },
  localNotice: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 13, backgroundColor: colors.pinkSurface, borderWidth: 1, borderColor: colors.border, padding: 11 },
  localText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
});
