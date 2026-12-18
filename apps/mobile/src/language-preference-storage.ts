import * as SecureStore from "expo-secure-store";
import { DEFAULT_LANGUAGE_PREFERENCES, parseLanguagePreferences, serializeLanguagePreferences, type LanguagePreferences } from "./language-preferences";

const STORAGE_KEY = "uokay.language-preferences.v1";

export async function loadLanguagePreferences(): Promise<LanguagePreferences> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    return parseLanguagePreferences(raw);
  } catch {
    return DEFAULT_LANGUAGE_PREFERENCES;
  }
}

export async function saveLanguagePreferences(preferences: LanguagePreferences): Promise<void> {
  const serialized = serializeLanguagePreferences(preferences);
  await SecureStore.setItemAsync(STORAGE_KEY, serialized);
}
