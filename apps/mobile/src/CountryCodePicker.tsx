import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";
import { getCalendars, getLocales } from "expo-localization";
import React, { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { resolveDeviceRegionCode } from "./device-region";
import { LocalizedText as Text } from "./localization";
import { colors, sizes } from "./theme";

export type CountryCodeOption = {
  regionCode: string;
  name: string;
  callingCode: string;
  flag: string;
};

type CountryCodePickerProps = {
  regionCode: string;
  onSelect: (option: CountryCodeOption) => void;
  disabled?: boolean;
};

const displayNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

function flagForRegion(regionCode: string) {
  return String.fromCodePoint(...regionCode.toUpperCase().split("").map((letter) => 127397 + letter.charCodeAt(0)));
}

const countryOptions: CountryCodeOption[] = getCountries()
  .map((regionCode) => ({
    regionCode,
    name: displayNames?.of(regionCode) ?? regionCode,
    callingCode: `+${getCountryCallingCode(regionCode)}`,
    flag: flagForRegion(regionCode),
  }))
  .sort((left, right) => left.name.localeCompare(right.name));

export function getDeviceRegionCode() {
  const timeZone = getCalendars()[0]?.timeZone;
  const localeRegionCode = getLocales()[0]?.regionCode;
  return resolveDeviceRegionCode(
    timeZone,
    localeRegionCode,
    isSupportedCountryRegion,
    (regionCode) => `+${getCountryCallingCode(regionCode as CountryCode)}`,
  ) ?? "";
}

export function isSupportedCountryRegion(regionCode: string) {
  return countryOptions.some((country) => country.regionCode === regionCode.toUpperCase());
}

export function getCountryOption(regionCode: string | undefined) {
  return countryOptions.find((country) => country.regionCode === regionCode?.toUpperCase());
}

export function CountryCodePicker({ regionCode, onSelect, disabled = false }: CountryCodePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = getCountryOption(regionCode);
  const filteredCountries = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return countryOptions;
    return countryOptions.filter((country) =>
      country.name.toLocaleLowerCase().includes(normalized) ||
      country.regionCode.toLocaleLowerCase().includes(normalized) ||
      country.callingCode.includes(normalized),
    );
  }, [query]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const choose = (country: CountryCodeOption) => {
    onSelect(country);
    close();
  };

  return (
    <>
      <Pressable
        testID="login-country-code"
        accessibilityRole="button"
        accessibilityLabel={selected ? `Country code, ${selected.name}, ${selected.callingCode}` : "Choose country code"}
        accessibilityHint="Opens the searchable country and calling code list"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, disabled && styles.disabled, pressed && styles.pressed]}
      >
        <View style={styles.triggerValue}>
          {selected ? <NativeText accessibilityElementsHidden allowFontScaling={false} style={styles.flag}>{selected.flag}</NativeText> : null}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.3} style={styles.triggerCode}>{selected?.callingCode ?? "Select"}</Text>
        </View>
        <View style={styles.triggerChevron}><Ionicons name="chevron-down" size={15} color={colors.textSecondary} /></View>
      </Pressable>

      <Modal animationType="slide" onRequestClose={close} transparent visible={open}>
        <View style={styles.backdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close country list" onPress={close} style={StyleSheet.absoluteFill} />
          <View accessibilityViewIsModal style={styles.sheet}>
            <View style={styles.grabber} />
            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <Text style={styles.kicker}>PHONE NUMBER</Text>
                <Text style={styles.title}>Choose your country</Text>
                <Text style={styles.subtitle}>Suggested from your device timezone when it maps to one country. You can change it anytime.</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close country list" onPress={close} style={styles.closeButton}>
                <Ionicons name="close" size={21} color={colors.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
              <TextInput
                accessibilityLabel="Search countries or calling codes"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setQuery}
                placeholder="Search country or code"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                style={styles.searchInput}
                value={query}
              />
              {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery("")} hitSlop={8}><Ionicons name="close-circle" size={19} color={colors.textSecondary} /></Pressable> : null}
            </View>
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={filteredCountries}
              keyExtractor={(country) => country.regionCode}
              ListEmptyComponent={<Text style={styles.empty}>No countries match that search.</Text>}
              renderItem={({ item }) => {
                const isSelected = item.regionCode === selected?.regionCode;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => choose(item)}
                    style={({ pressed }) => [styles.countryRow, isSelected && styles.countryRowSelected, pressed && styles.pressed]}
                  >
                    <NativeText accessibilityElementsHidden style={styles.rowFlag}>{item.flag}</NativeText>
                    <Text numberOfLines={1} style={styles.countryName}>{item.name}</Text>
                    <Text style={styles.regionCode}>{item.regionCode}</Text>
                    <Text style={styles.callingCode}>{item.callingCode}</Text>
                    {isSelected ? <Ionicons name="checkmark-circle" size={19} color={colors.primary} /> : null}
                  </Pressable>
                );
              }}
              style={styles.countryList}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { minHeight: Math.max(52, sizes.touchTarget), minWidth: 0, width: "100%", flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  triggerValue: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0 },
  flag: { width: 22, flexShrink: 0, textAlign: "center", fontSize: 17 },
  triggerCode: { flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  triggerChevron: { width: 15, flexShrink: 0, alignItems: "center" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.textPrimary + "66" },
  sheet: { maxHeight: "94%", minHeight: "72%", paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  grabber: { alignSelf: "center", width: 38, height: 4, borderRadius: 3, backgroundColor: colors.border, marginBottom: 19 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 14 },
  headerCopy: { flex: 1, gap: 3 },
  kicker: { color: colors.primaryPressed, fontSize: 9, fontWeight: "800", letterSpacing: 1.15 },
  title: { color: colors.textPrimary, fontSize: 21, fontWeight: "800" },
  subtitle: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  closeButton: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.blueSurface },
  searchBox: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.textPrimary, fontSize: 14 },
  countryList: { flex: 1, marginTop: 1 },
  countryRow: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 9, borderBottomWidth: 1, borderColor: colors.border },
  countryRowSelected: { backgroundColor: colors.blueSurface, borderRadius: 11, borderBottomColor: "transparent" },
  rowFlag: { width: 25, fontSize: 17 },
  countryName: { flex: 1, minWidth: 0, color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  regionCode: { width: 26, color: colors.textMuted, fontSize: 10, fontWeight: "700" },
  callingCode: { minWidth: 40, color: colors.textPrimary, fontSize: 13, textAlign: "right", fontWeight: "700" },
  empty: { padding: 20, color: colors.textSecondary, fontSize: 13, textAlign: "center" },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.62 },
});
