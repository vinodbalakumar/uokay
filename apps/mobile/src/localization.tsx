import React, { createContext, useContext } from "react";
import { Pressable as NativePressable, Text as NativeText, TextInput as NativeTextInput, type PressableProps, type TextInputProps, type TextProps } from "react-native";
import type { UiLanguage } from "./language-preferences";
import { translateMessage } from "./localization-catalog";


const LanguageContext = createContext<UiLanguage>("en");

export function LanguageProvider({ language, children }: { language: UiLanguage; children: React.ReactNode }) {
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

function translateNode(node: React.ReactNode, language: UiLanguage): React.ReactNode {
  if (typeof node === "string") return translateMessage(node, language);
  if (Array.isArray(node)) return node.map((child) => translateNode(child, language));
  return node;
}

export function LocalizedText({ children, accessibilityLabel, accessibilityHint, translateContent = true, ...props }: TextProps & { translateContent?: boolean }) {
  const language = useContext(LanguageContext);
  return <NativeText accessibilityLabel={accessibilityLabel ? (translateContent ? translateMessage(accessibilityLabel, language) : accessibilityLabel) : undefined} accessibilityHint={accessibilityHint ? (translateContent ? translateMessage(accessibilityHint, language) : accessibilityHint) : undefined} {...props}>{translateContent ? translateNode(children, language) : children}</NativeText>;
}

export function LocalizedTextInput({ placeholder, accessibilityLabel, accessibilityHint, ...props }: TextInputProps) {
  const language = useContext(LanguageContext);
  return <NativeTextInput placeholder={placeholder ? translateMessage(placeholder, language) : undefined} accessibilityLabel={accessibilityLabel ? translateMessage(accessibilityLabel, language) : undefined} accessibilityHint={accessibilityHint ? translateMessage(accessibilityHint, language) : undefined} {...props} />;
}

export function LocalizedPressable({ accessibilityLabel, accessibilityHint, ...props }: PressableProps) {
  const language = useContext(LanguageContext);
  return <NativePressable accessibilityLabel={accessibilityLabel ? translateMessage(accessibilityLabel, language) : undefined} accessibilityHint={accessibilityHint ? translateMessage(accessibilityHint, language) : undefined} {...props} />;
}


