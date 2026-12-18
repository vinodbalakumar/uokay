import React, { useState } from "react";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { LocalizedText as Text } from "./localization";
import { colors, typography } from "./theme";
import { dateOfBirthLabel, formatDateOnly, parseDateOnly } from "./date-only";
import type { DateOfBirthFieldProps } from "./DateOfBirthField.types";

export type { DateOfBirthFieldProps } from "./DateOfBirthField.types";

export function DateOfBirthField({ value, onChange, maximumDate, error, disabled = false }: DateOfBirthFieldProps) {
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState(() => parseDateOnly(value) ?? maximumDate);
  const selected = parseDateOnly(value);

  const open = () => {
    setDraft(selected ?? maximumDate);
    setVisible(true);
  };
  const handleChange = (event: DateTimePickerEvent, date?: Date) => {
    if (Platform.OS === "android") setVisible(false);
    if (event.type === "set" && date) {
      if (Platform.OS === "ios") setDraft(date);
      else onChange(formatDateOnly(date));
    }
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Date of birth</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={selected ? `Date of birth, ${dateOfBirthLabel(value)}` : "Choose date of birth"}
        accessibilityHint="Opens a calendar date selector. You must be at least 18 years old."
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={open}
        style={[styles.input, error && styles.inputError, disabled && styles.disabled]}
      >
        <Text style={[styles.value, !selected && styles.placeholder]}>{selected ? dateOfBirthLabel(value) : "Select your date of birth"}</Text>
        <Ionicons name="calendar-outline" size={19} color={colors.primary} />
      </Pressable>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      {Platform.OS === "android" && visible ? (
        <DateTimePicker
          display="calendar"
          maximumDate={maximumDate}
          mode="date"
          onChange={handleChange}
          value={draft}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal animationType="slide" onRequestClose={() => setVisible(false)} transparent visible={visible}>
          <View style={styles.scrim}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close date picker" onPress={() => setVisible(false)} style={StyleSheet.absoluteFill} />
            <View style={styles.sheet}>
              <View style={styles.sheetHeader}>
                <Pressable accessibilityRole="button" onPress={() => setVisible(false)}><Text style={styles.cancel}>Cancel</Text></Pressable>
                <Text style={styles.sheetTitle}>Date of birth</Text>
                <Pressable accessibilityRole="button" onPress={() => { onChange(formatDateOnly(draft)); setVisible(false); }}><Text style={styles.done}>Done</Text></Pressable>
              </View>
              <DateTimePicker display="spinner" maximumDate={maximumDate} mode="date" onChange={handleChange} value={draft} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 7 },
  label: { color: colors.textPrimary, ...typography.fieldLabel },
  input: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 12, backgroundColor: colors.white, paddingHorizontal: 13 },
  inputError: { borderColor: colors.error },
  disabled: { opacity: 0.62 },
  error: { color: colors.error, fontSize: 12, lineHeight: 18 },
  value: { flex: 1, color: colors.textPrimary, ...typography.inputText },
  placeholder: { color: colors.textMuted },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.white, paddingTop: 16, paddingBottom: 28, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingBottom: 8 },
  sheetTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "700" },
  cancel: { color: colors.textSecondary, fontSize: 14, fontWeight: "600" },
  done: { color: colors.primary, fontSize: 14, fontWeight: "800" },
});
