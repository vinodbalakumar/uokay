export type UiLanguage = "en" | "hi" | "te";
export type ConversationLanguage = "English" | "Hindi" | "Telugu";

export interface LanguagePreferences {
  uiLanguage: UiLanguage;
  conversationLanguage: ConversationLanguage;
}

export const DEFAULT_LANGUAGE_PREFERENCES: LanguagePreferences = {
  uiLanguage: "en",
  conversationLanguage: "English",
};

export const UI_LANGUAGE_OPTIONS: { value: UiLanguage; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "te", label: "తెలుగు" },
];

export const CONVERSATION_LANGUAGE_OPTIONS: ConversationLanguage[] = ["English", "Hindi", "Telugu"];

const settingsCopy: Record<UiLanguage, {
  yourAccount: string;
  settings: string;
  uiLanguage: string;
  conversationLanguage: string;
  languageScope: string;
  notifications: string;
  inbox: string;
  blockedAccounts: string;
  support: string;
  contact: string;
  backToHome: string;
}> = {
  en: {
    yourAccount: "YOUR ACCOUNT", settings: "Settings", uiLanguage: "App language",
    conversationLanguage: "Conversation language", languageScope: "Your app language is applied across the screens available in this build.",
    notifications: "Notifications", inbox: "Inbox", blockedAccounts: "Blocked accounts", support: "Support", contact: "Contact", backToHome: "Back to Home",
  },
  hi: {
    yourAccount: "आपका खाता", settings: "सेटिंग्स", uiLanguage: "ऐप की भाषा",
    conversationLanguage: "बातचीत की भाषा", languageScope: "ऐप की भाषा इस बिल्ड में उपलब्ध सभी स्क्रीन पर लागू होती है।",
    notifications: "सूचनाएँ", inbox: "इनबॉक्स", blockedAccounts: "ब्लॉक किए गए खाते", support: "सहायता", contact: "संपर्क", backToHome: "होम पर जाएँ",
  },
  te: {
    yourAccount: "మీ ఖాతా", settings: "సెట్టింగ్‌లు", uiLanguage: "యాప్ భాష",
    conversationLanguage: "సంభాషణ భాష", languageScope: "ఈ బిల్డ్‌లో అందుబాటులో ఉన్న స్క్రీన్‌లన్నింటికీ యాప్ భాష వర్తిస్తుంది.",
    notifications: "నోటిఫికేషన్‌లు", inbox: "ఇన్‌బాక్స్", blockedAccounts: "బ్లాక్ చేసిన ఖాతాలు", support: "సహాయం", contact: "సంప్రదించండి", backToHome: "హోమ్‌కు వెళ్లండి",
  },
};

export function getSettingsCopy(language: UiLanguage) {
  return settingsCopy[language];
}

export function isUiLanguage(value: unknown): value is UiLanguage {
  return value === "en" || value === "hi" || value === "te";
}

export function isConversationLanguage(value: unknown): value is ConversationLanguage {
  return value === "English" || value === "Hindi" || value === "Telugu";
}

export function mergeConversationLanguage(profileLanguages: string[], selected: ConversationLanguage) {
  const supported = new Set<string>(CONVERSATION_LANGUAGE_OPTIONS);
  const otherLanguages = profileLanguages.filter((language) => !supported.has(language));
  return [...otherLanguages, selected];
}

export function parseLanguagePreferences(raw: string | null): LanguagePreferences {
  if (!raw) return DEFAULT_LANGUAGE_PREFERENCES;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return DEFAULT_LANGUAGE_PREFERENCES;
    const record = value as Record<string, unknown>;
    return {
      uiLanguage: isUiLanguage(record.uiLanguage) ? record.uiLanguage : "en",
      conversationLanguage: isConversationLanguage(record.conversationLanguage) ? record.conversationLanguage : "English",
    };
  } catch {
    return DEFAULT_LANGUAGE_PREFERENCES;
  }
}

export function serializeLanguagePreferences(preferences: LanguagePreferences): string {
  return JSON.stringify(preferences);
}

