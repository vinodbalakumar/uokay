import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { getConversationStarters, STARTER_LANGUAGES, STARTER_TOPICS, STARTER_MOODS, type StarterLanguage, type StarterTopic, type StarterMood } from "./conversation-starters";
import { colors, sizes } from "./theme";

function ChoiceGroup<T extends string>({ title, options, selected, onSelect }: {
  title: string; options: readonly { id: T; label: string }[]; selected: T | null; onSelect: (id: T) => void;
}) {
  return <View style={s.group}>
    <Text accessibilityRole="header" style={s.groupLabel}>{title}</Text>
    <View style={s.chips}>{options.map(option =>
      <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: selected === option.id }}
        onPress={() => onSelect(option.id)} style={[s.chip, selected === option.id && s.chipSelected]}>
        <Text style={[s.chipText, selected === option.id && s.chipTextSelected]}>{option.label}</Text>
      </Pressable>)}</View>
  </View>;
}

/** Curated free, on-device suggestions. Choosing a question never contacts a person. */
export function ConversationStarters() {
  const [language, setLanguage] = useState<StarterLanguage | null>(null);
  const [topic, setTopic] = useState<StarterTopic | null>(null);
  const [mood, setMood] = useState<StarterMood | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const prompts = getConversationStarters(language, topic, mood);
  const selectedPrompt = selected === null ? null : prompts[selected] ?? null;

  return <View style={s.container} testID="conversation-starters">
    <View style={s.header}>
      <View style={s.icon}><Ionicons name="chatbubble-ellipses-outline" size={23} color={colors.primaryButton}/></View>
      <View style={s.headerText}>
        <Text accessibilityRole="header" style={s.title}>Conversation starters</Text>
        <Text style={s.subtitle}>Find a question for your next conversation.</Text>
      </View>
    </View>
    <Text style={s.intro}>Select a language, interest and mood. These are curated suggestions, not AI-generated messages.</Text>
    <ChoiceGroup title="Language" options={STARTER_LANGUAGES} selected={language} onSelect={value=>{setLanguage(value);setSelected(null);}}/>
    <ChoiceGroup title="Interest" options={STARTER_TOPICS} selected={topic} onSelect={value=>{setTopic(value);setSelected(null);}}/>
    <ChoiceGroup title="Mood" options={STARTER_MOODS} selected={mood} onSelect={value=>{setMood(value);setSelected(null);}}/>
    {prompts.length === 0 ? <View style={s.empty}><Text style={s.hint}>Make all three selections to see questions.</Text></View> :
      <View style={s.results}>
        <Text accessibilityRole="header" style={s.groupLabel}>Choose a question</Text>
        {prompts.map((prompt,index)=><Pressable key={prompt} accessibilityRole="button" accessibilityState={{ selected: selected===index }}
          onPress={()=>setSelected(index)} style={[s.result,selected===index && s.resultSelected]}>
          <Text translateContent={false} style={s.question}>{prompt}</Text>
          <Ionicons name={selected===index?"checkmark-circle":"chevron-forward"} size={20}
            color={selected===index?colors.primaryButton:colors.textMuted}/>
        </Pressable>)}
      </View>}
    {selectedPrompt ? <View style={s.chosen} accessibilityLiveRegion="polite">
      <Text style={s.groupLabel}>Your chosen question</Text>
      <Text translateContent={false} selectable style={s.chosenText}>{selectedPrompt}</Text>
      <Text style={s.hint}>Press and hold the question to copy. Share only if you choose.</Text>
    </View> : null}
    <View style={s.privacy}><Ionicons name="shield-checkmark-outline" size={18} color={colors.primaryButton}/>
      <Text style={s.hint}>Private and free. Your selections stay on this device.</Text>
    </View>
  </View>;
}

const s = StyleSheet.create({
  container:{gap:14},
  header:{flexDirection:"row",alignItems:"center",gap:11},
  icon:{width:46,height:46,borderRadius:14,backgroundColor:colors.pinkSurface,alignItems:"center",justifyContent:"center"},
  headerText:{flex:1,minWidth:0,gap:3},
  title:{fontSize:24,fontWeight:"800",color:colors.textPrimary},
  subtitle:{fontSize:13,lineHeight:19,color:colors.textSecondary},
  intro:{fontSize:14,lineHeight:20,color:colors.textMuted},
  group:{gap:8},
  groupLabel:{fontSize:14,fontWeight:"800",color:colors.textPrimary},
  chips:{flexDirection:"row",flexWrap:"wrap",gap:7},
  chip:{minHeight:sizes.touchTarget,borderRadius:20,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white,paddingHorizontal:13,justifyContent:"center"},
  chipSelected:{backgroundColor:colors.pinkSurface,borderColor:colors.primary},
  chipText:{fontSize:13,fontWeight:"700",color:colors.textSecondary},
  chipTextSelected:{color:colors.textPrimary},
  empty:{borderWidth:1,borderColor:colors.border,borderRadius:14,padding:15,backgroundColor:colors.surface},
  results:{gap:8},
  result:{minHeight:sizes.touchTarget,borderWidth:1,borderColor:colors.border,borderRadius:14,padding:13,flexDirection:"row",alignItems:"center",gap:8,backgroundColor:colors.white},
  resultSelected:{backgroundColor:colors.pinkSurface,borderColor:colors.primary},
  question:{flex:1,fontSize:16,lineHeight:23,color:colors.textPrimary,fontWeight:"600"},
  chosen:{gap:8,borderRadius:14,padding:14,borderWidth:1,borderColor:colors.border,backgroundColor:colors.pinkSurface},
  chosenText:{fontSize:18,lineHeight:26,color:colors.textPrimary,fontWeight:"700"},
  hint:{flexShrink:1,fontSize:12,lineHeight:18,color:colors.textSecondary},
  privacy:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:4},
});
