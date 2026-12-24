import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleSheet, View, type TextInputProps, type StyleProp, type ViewStyle } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { colors, radius, spacing, typography } from "./theme";

export function AppCheckbox({ checked, label, onPress, error = false, disabled = false }: {
  checked: boolean;
  label: string;
  onPress: () => void;
  error?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} style={[styles.checkboxRow, disabled && styles.disabled]}>
      <View style={[styles.checkboxTouch, error && styles.checkboxTouchError]}>
        <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
          {checked ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
        </View>
      </View>
      <Text style={styles.checkboxLabel}>{label}</Text>
    </Pressable>
  );
}

export function InlineValidationMessage({ children }: { children: string }) {
  return (
    <View accessibilityRole="alert" style={styles.validationRow}>
      <Ionicons name="alert-circle" size={15} color={colors.error} />
      <Text style={styles.validationText}>{children}</Text>
    </View>
  );
}

type FormInputProps = Omit<TextInputProps, "accessibilityLabel" | "onChangeText" | "style" | "value"> & {
  label: string;
  showLabel?: boolean;
  value: string;
  onChangeText: (value: string) => void;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
};

export function FormInput({ label, showLabel = true, value, onChangeText, error, containerStyle, onFocus, onBlur, ...inputProps }: FormInputProps) {
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={[styles.formInputField, containerStyle]}>
      {showLabel ? <Text style={styles.formInputLabel}>{label}</Text> : null}
      <TextInput
        {...inputProps}
        accessibilityLabel={label}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); onBlur?.(event); }}
        onChangeText={onChangeText}
        style={[styles.formInput, focused && styles.formInputFocused, error && styles.formInputError]}
        value={value}
      />
      {error ? <InlineValidationMessage>{error}</InlineValidationMessage> : null}
    </View>
  );
}

export function PrimaryButton({ label, onPress, disabled, loading }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const unavailable = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: unavailable, busy: Boolean(loading) }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [styles.primaryButton, disabled && !loading && styles.primaryButtonDisabled, pressed && !unavailable && styles.primaryButtonPressed]}
    >
      {loading ? <ActivityIndicator color={colors.white} /> : (
        <>
          <Text style={styles.primaryButtonText}>{label}</Text>
          <Ionicons name="arrow-forward" size={20} color={colors.white} />
        </>
      )}
    </Pressable>
  );
}

export function PrivacyInformation({ children }: { children: string }) {
  return (
    <View style={styles.privacyRow}>
      <Ionicons name="shield-checkmark-outline" size={19} color={colors.primary} />
      <Text style={styles.privacyText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  checkboxRow: { width: "100%", minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.small },
  checkboxTouch: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.small },
  checkboxTouchError: { backgroundColor: colors.errorSurface },
  checkbox: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 6, backgroundColor: colors.white },
  checkboxChecked: { borderColor: colors.primary, backgroundColor: colors.primary },
  checkboxLabel: { flex: 1, color: colors.textSecondary, ...typography.supportingText },
  validationRow: { flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 5 },
  validationText: { flex: 1, color: colors.error, ...typography.caption },
  formInputField: { minWidth: 0, gap: spacing.xsmall },
  formInputLabel: { color: colors.textPrimary, ...typography.fieldLabel },
  formInput: { minHeight: 52, width: "100%", borderRadius: 12, borderWidth: 1, borderColor: colors.inputBorder, color: colors.textPrimary, backgroundColor: colors.surface, paddingHorizontal: 13, paddingVertical: 11, ...typography.inputText },
  formInputFocused: { borderColor: colors.inputFocused },
  formInputError: { borderColor: colors.error },
  primaryButton: { minHeight: 56, width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.small, paddingHorizontal: spacing.large, borderRadius: radius.card - 6, backgroundColor: colors.primaryButton },
  primaryButtonDisabled: { backgroundColor: colors.primaryDisabled },
  primaryButtonPressed: { backgroundColor: colors.primaryPressed },
  primaryButtonText: { color: colors.white, ...typography.button, fontWeight: "600" },
  privacyRow: { width: "100%", maxWidth: 430, flexDirection: "row", alignItems: "flex-start", justifyContent: "center", gap: spacing.small, paddingHorizontal: spacing.small },
  privacyText: { flex: 1, color: colors.textSecondary, ...typography.supportingText, textAlign: "left" },
  disabled: { opacity: 0.62 },
});
