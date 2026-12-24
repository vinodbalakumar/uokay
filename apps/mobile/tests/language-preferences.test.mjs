import assert from "node:assert/strict";
import test from "node:test";
import { getLocalizedMessageCount, translateMessage } from "../src/localization-catalog.ts";
import {
  DEFAULT_LANGUAGE_PREFERENCES,
  CONVERSATION_LANGUAGE_OPTIONS,
  UI_LANGUAGE_OPTIONS,
  getSettingsCopy,
  isConversationLanguage,
  isUiLanguage,
  mergeConversationLanguage,
  parseLanguagePreferences,
  serializeLanguagePreferences,
} from "../src/language-preferences.ts";

test("ships the three app locales and describes app-wide language behavior", () => {
  assert.deepEqual(UI_LANGUAGE_OPTIONS.map((option) => option.value), ["en", "hi", "te"]);
  for (const language of ["en", "hi", "te"]) {
    const copy = getSettingsCopy(language);
    assert.ok(copy.settings.length > 0);
    assert.ok(copy.languageScope.length > 0);
  }
});

test("localizes representative copy across main routes and keeps safe English fallback", () => {
  const routes = ["Home", "Find a new perspective.", "Friend requests", "Rooms", "Blocked accounts", "UCoin balance"];
  for (const source of routes) {
    assert.notEqual(translateMessage(source, "hi"), source, `${source} Hindi`);
    assert.notEqual(translateMessage(source, "te"), source, `${source} Telugu`);
    assert.equal(translateMessage(source, "en"), source);
  }
  assert.ok(getLocalizedMessageCount("hi") >= 150);
  assert.ok(getLocalizedMessageCount("te") >= 150);
  assert.equal(translateMessage("Uncatalogued UOkay feature", "hi"), "Uncatalogued UOkay feature");
});

test("defaults conversation and UI language to English", () => {
  assert.deepEqual(DEFAULT_LANGUAGE_PREFERENCES, { uiLanguage: "en", conversationLanguage: "English" });
});

test("validates supported choices and rejects unknown values", () => {
  for (const language of ["English", "Hindi", "Telugu"]) assert.equal(isConversationLanguage(language), true);
  for (const language of ["en", "hi", "te"]) assert.equal(isUiLanguage(language), true);
  assert.equal(isConversationLanguage("Tamil"), false);
  assert.equal(isUiLanguage("ta"), false);
  assert.deepEqual(CONVERSATION_LANGUAGE_OPTIONS, ["English", "Hindi", "Telugu"]);
});

test("conversation preference replaces supported defaults without discarding other profile languages", () => {
  assert.deepEqual(mergeConversationLanguage(["English", "Hindi", "Tamil"], "Telugu"), ["Tamil", "Telugu"]);
  assert.deepEqual(mergeConversationLanguage([], "Hindi"), ["Hindi"]);
});

test("preference persistence serializes supported values and safely defaults malformed or unknown data", () => {
  const preferences = { uiLanguage: "te", conversationLanguage: "Hindi" };
  assert.deepEqual(parseLanguagePreferences(serializeLanguagePreferences(preferences)), preferences);
  assert.deepEqual(parseLanguagePreferences("not json"), DEFAULT_LANGUAGE_PREFERENCES);
  assert.deepEqual(parseLanguagePreferences(null), DEFAULT_LANGUAGE_PREFERENCES);
  assert.deepEqual(parseLanguagePreferences('{"uiLanguage":"xx","conversationLanguage":"Tamil"}'), DEFAULT_LANGUAGE_PREFERENCES);
});
