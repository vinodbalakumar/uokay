import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { CountryCodePicker, getCountryOption, isSupportedCountryRegion, type CountryCodeOption } from "./CountryCodePicker";
import { isSupportedPhoneVerificationRegion } from "./phone-input";
import { canRequestOtp, createFieldInteractionState, getVisibleFieldError, markFieldDirty, markFieldTouched } from "./form-validation";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import type { LegalDocument } from "./LegalDocumentSheet";
import { AppCheckbox, FormInput, InlineValidationMessage, PrimaryButton, PrivacyInformation } from "./LoginControls";
import { OnboardingHeader } from "./OnboardingHeader";
import { parseMobileNumber, sanitizePhoneInput } from "./phone-input";
import { getLoginPhoneLayout } from "./login-phone-layout";
import { colors, spacing, typography } from "./theme";

type Props = {
  regionCode: string;
  onSelectCountry: (country: CountryCodeOption) => void;
  phone: string;
  onPhoneChange: (phone: string) => void;
  ageConfirmed: boolean;
  onAgeConfirmedChange: (value: boolean) => void;
  termsAccepted: boolean;
  onTermsAcceptedChange: (value: boolean) => void;
  privacyAccepted: boolean;
  onPrivacyAcceptedChange: (value: boolean) => void;
  onBack: () => void;
  onOpenLegal: (document: LegalDocument) => void;
  onRequestOtp: () => void;
  loading: boolean;
  requestError: string;
};

function LoginIllustration({ height }: { height: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.illustration, { height }]}>
      <Svg width="100%" height="100%" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
        <Ellipse cx="160" cy="96" rx="83" ry="68" fill={colors.lavenderSurface} />
        <Circle cx="76" cy="54" r="6" fill={colors.pinkSurface} />
        <Circle cx="245" cy="125" r="5" fill={colors.pinkSurface} />
        <Circle cx="217" cy="38" r="4" fill={colors.blueSurface} />
        <Rect x="133" y="17" width="54" height="126" rx="15" fill={colors.white} stroke={colors.primary} strokeWidth="3" />
        <Rect x="141" y="30" width="38" height="96" rx="8" fill={colors.background} />
        <Rect x="150" y="22" width="20" height="3" rx="2" fill={colors.pinkSurface} />
        <Rect x="148" y="133" width="24" height="4" rx="2" fill={colors.pinkSurface} />
        <Path d="M146 55h25M146 63h18" stroke={colors.inputBorder} strokeWidth="4" strokeLinecap="round" />
        <Path d="M112 65c0-10 8-18 18-18s18 8 18 18-8 18-18 18h-2l-9 7 2-10c-6-3-9-8-9-15Z" fill={colors.primary} />
        <Circle cx="125" cy="65" r="2" fill={colors.white} />
        <Circle cx="131" cy="65" r="2" fill={colors.white} />
        <Circle cx="137" cy="65" r="2" fill={colors.white} />
        <Path d="M174 92c0-9 7-16 16-16s16 7 16 16-7 16-16 16h-3l-7 6 1-8c-4-3-7-8-7-14Z" fill={colors.secondary} />
        <Path d="M220 63c-6-7-17 1-8 10l8 7 8-7c9-9-2-17-8-10Z" fill={colors.accent} />
        <Path d="M91 111c6-5 14-3 15 3s-7 12-13 9l-8 4 2-8c-2-3 0-6 4-8Z" fill={colors.pinkSurface} stroke={colors.primary} strokeWidth="1.5" />
        <Circle cx="226" cy="103" r="12" fill={colors.blueSurface} />
        <Path d="M222 103h8M226 99v8" stroke={colors.secondaryPressed} strokeWidth="2" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export function LoginScreen({
  regionCode,
  onSelectCountry,
  phone,
  onPhoneChange,
  ageConfirmed,
  onAgeConfirmedChange,
  termsAccepted,
  onTermsAcceptedChange,
  privacyAccepted,
  onPrivacyAcceptedChange,
  onBack,
  onOpenLegal,
  onRequestOtp,
  loading,
  requestError,
}: Props) {
  const { width, height: viewportHeight, fontScale } = useWindowDimensions();
  const compact = width < 375 || viewportHeight < 700;
  const [formCardWidth, setFormCardWidth] = useState<number | null>(null);
  const estimatedCardWidth = Math.min(Math.max(0, width - 2 * spacing.large), width >= 768 ? 540 : 500);
  const phoneLayout = getLoginPhoneLayout(formCardWidth ?? estimatedCardWidth, fontScale, spacing.large, spacing.small);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [countryField, setCountryField] = useState(() => createFieldInteractionState(regionCode));
  const [phoneField, setPhoneField] = useState(() => createFieldInteractionState(phone));
  const [ageField, setAgeField] = useState(() => createFieldInteractionState(ageConfirmed));
  const [legalField, setLegalField] = useState(() => createFieldInteractionState(termsAccepted && privacyAccepted));
  const [submitAttempted, setSubmitAttempted] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const selectedCountryIsValid = isSupportedCountryRegion(regionCode);
  const parsedPhone = parseMobileNumber(phone, regionCode);
  const phoneRegionMatchesSelection = Boolean(parsedPhone
    && isSupportedPhoneVerificationRegion(parsedPhone.regionCode)
    && parsedPhone.regionCode === regionCode.toUpperCase());
  const canSubmit = canRequestOtp({
    countryValid: selectedCountryIsValid,
    phoneValid: phoneRegionMatchesSelection,
    ageConfirmed,
    legalConsentValid: termsAccepted && privacyAccepted,
    submitting: loading,
  });
  const countryError = getVisibleFieldError(selectedCountryIsValid ? null : "Select your country code.", countryField, submitAttempted);
  const phoneError = getVisibleFieldError(
    !phone.trim() ? "Enter your mobile number." : !parsedPhone ? "Enter a valid mobile number."
      : !isSupportedPhoneVerificationRegion(parsedPhone.regionCode) ? "Phone sign-in is currently available only for United States and India numbers."
        : parsedPhone.regionCode !== regionCode.toUpperCase() ? "Choose the country that matches this phone number." : null,
    phoneField,
    submitAttempted,
  );
  const ageError = getVisibleFieldError(ageConfirmed ? null : "Confirm that you are at least 18 years old.", ageField, submitAttempted);
  const legalError = getVisibleFieldError(termsAccepted && privacyAccepted ? null : "Agree to the Terms of Use and Privacy Policy to continue.", legalField, submitAttempted);
  const submitForm = () => {
    setSubmitAttempted(true);
    if (canSubmit) onRequestOtp();
  };
  const illustrationHeight = keyboardVisible ? 0 : compact ? 112 : Math.min(148, Math.max(124, viewportHeight * 0.18));
  const phoneFields = (
    <View testID="login-phone-fields" style={[styles.phoneFields, { width: phoneLayout.rowWidth }]}>
      <View style={styles.phoneRow}>
        <Text style={[styles.phoneLabel, { width: phoneLayout.countryWidth }]}>Country code</Text>
        <Text style={[styles.phoneLabel, styles.phoneField]}>Phone number</Text>
      </View>
      <View testID="login-phone-controls" style={styles.phoneRow}>
        <View style={[styles.countryField, { width: phoneLayout.countryWidth }]}>
          <CountryCodePicker
            regionCode={regionCode}
            disabled={loading}
            onSelect={(country) => { setCountryField((state) => markFieldTouched(markFieldDirty(state, country.regionCode))); onSelectCountry(country); }}
          />
          {countryError ? <InlineValidationMessage>{countryError}</InlineValidationMessage> : null}
        </View>

        <View style={styles.phoneField}>
          <FormInput
            label="Phone number"
            showLabel={false}
            testID="login-phone-number"
            accessibilityHint="Enter a mobile number. Include a plus sign for an international number."
            autoComplete="off"
            autoCorrect={false}
            editable={!loading}
            error={phoneError}
            keyboardType="phone-pad"
            maxLength={24}
            onBlur={() => setPhoneField((state) => markFieldTouched(state))}
            onChangeText={(value) => {
              const sanitized = sanitizePhoneInput(value);
              setPhoneField((state) => markFieldDirty(state, sanitized));
              onPhoneChange(sanitized);
              if (sanitized.trimStart().startsWith("+")) {
                const parsed = parseMobileNumber(sanitized, regionCode);
                const country = getCountryOption(parsed?.regionCode);
                if (country && country.regionCode !== regionCode.toUpperCase()) onSelectCountry(country);
              }
            }}
            placeholder="Mobile number"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            textContentType="none"
            importantForAutofill="no"
            value={phone}
          />
        </View>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.keyboardRoot} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.content, { maxWidth: width >= 768 ? 540 : 500 }]}>
          <OnboardingHeader onBack={onBack} />

          {illustrationHeight > 0 ? <LoginIllustration height={illustrationHeight} /> : null}

          <View style={styles.headingBlock}>
            <Text style={styles.sectionLabel}>CREATE YOUR ACCOUNT</Text>
            <Text style={styles.title}>Start with a hello.</Text>
            <Text style={styles.description}>Phone sign-in is limited to United States and India numbers. SMS delivery and Google sign-in are not configured in this build. Approved development test accounts can use private verification.</Text>
          </View>

          <View style={styles.formCard} onLayout={event => { const measured = Math.floor(event.nativeEvent.layout.width); setFormCardWidth(previous => previous === measured ? previous : measured); }}>
            {phoneLayout.horizontalScroll ? <ScrollView horizontal bounces={false} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator>{phoneFields}</ScrollView> : phoneFields}

            <View style={styles.consentGroup}>
              <AppCheckbox checked={ageConfirmed} label="I confirm I am at least 18 years old." onPress={() => { const nextValue = !ageConfirmed; setAgeField((state) => markFieldTouched(markFieldDirty(state, nextValue))); onAgeConfirmedChange(nextValue); }} error={Boolean(ageError)} disabled={loading} />
              {ageError ? <InlineValidationMessage>{ageError}</InlineValidationMessage> : null}

              <View style={styles.legalRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel="I agree to the UOkay Terms of Use and Privacy Policy"
                  accessibilityState={{ checked: termsAccepted && privacyAccepted }}
                  disabled={loading}
                  onPress={() => { const nextValue = !(termsAccepted && privacyAccepted); setLegalField((state) => markFieldTouched(markFieldDirty(state, nextValue))); onTermsAcceptedChange(nextValue); onPrivacyAcceptedChange(nextValue); }}
                  style={[styles.legalCheckTarget, loading && styles.disabled]}
                >
                  <View style={[styles.legalCheck, termsAccepted && privacyAccepted && styles.legalCheckSelected]}>
                    {termsAccepted && privacyAccepted ? <Ionicons name="checkmark" size={15} color={colors.white} /> : null}
                  </View>
                </Pressable>
                <Text style={styles.legalCopy}>
                  I agree to the UOkay <Text accessibilityRole="link" onPress={() => onOpenLegal("terms")} style={styles.legalLink}>Terms of Use</Text> and <Text accessibilityRole="link" onPress={() => onOpenLegal("privacy")} style={styles.legalLink}>Privacy Policy</Text>.
                </Text>
              </View>
              {legalError ? <InlineValidationMessage>{legalError}</InlineValidationMessage> : null}
            </View>

            {requestError ? <InlineValidationMessage>{requestError}</InlineValidationMessage> : null}
            <PrimaryButton label="Get OTP" onPress={submitForm} loading={loading} disabled={!canSubmit} />
          </View>

          <PrivacyInformation>Your date of birth is not shown on your profile.</PrivacyInformation>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardRoot: { flex: 1, backgroundColor: colors.background },
  scrollContent: { flexGrow: 1, alignItems: "center", paddingHorizontal: spacing.large, paddingTop: spacing.medium, paddingBottom: spacing.large },
  content: { width: "100%", flex: 1, alignSelf: "center", gap: spacing.medium },
  illustration: { width: "100%", maxWidth: 320, alignSelf: "center", alignItems: "center", justifyContent: "center" },
  headingBlock: { gap: spacing.xsmall },
  sectionLabel: { color: colors.primary, ...typography.sectionLabel },
  title: { color: colors.textPrimary, ...typography.heroTitle },
  description: { color: colors.textSecondary, ...typography.body },
  formCard: { width: "100%", padding: spacing.large, gap: spacing.large, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  phoneFields: { gap: spacing.xsmall },
  phoneRow: { width: "100%", flexDirection: "row", alignItems: "flex-start", gap: spacing.small },
  phoneLabel: { color: colors.textPrimary, ...typography.fieldLabel },
  countryField: { flexShrink: 0, minWidth: 104, gap: spacing.xsmall },
  phoneField: { flex: 1, minWidth: 120, gap: spacing.xsmall },
  consentGroup: { gap: spacing.xsmall },
  legalRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xsmall },
  legalCheckTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  legalCheck: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 6, backgroundColor: colors.white },
  legalCheckSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  disabled: { opacity: 0.62 },
  legalCopy: { flex: 1, minHeight: 48, paddingTop: 10, color: colors.textSecondary, ...typography.supportingText },
  legalLink: { color: colors.primaryPressed, textDecorationLine: "underline", fontWeight: "700" },
});
