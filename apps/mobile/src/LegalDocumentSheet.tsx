import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "./theme";

export type LegalDocument = "terms" | "privacy";

type LegalDocumentSheetProps = {
  visible: boolean;
  document: LegalDocument;
  onClose: () => void;
};

const documents = {
  terms: {
    title: "Terms of Use",
    intro: "Local development draft · Not approved for public use",
    sections: [
      ["Who can use UOkay", "UOkay is intended for adults aged 18 and over. During local testing, age is self-declared and checked against the date of birth you enter. This is not independent identity or age verification."],
      ["Local account testing", "This development build uses restricted test verification; SMS delivery is not enabled. If you continue, your phone number, date of birth, consent record, and any profile details you add are handled by the UOkay development API and local database."],
      ["Respect and safety", "Treat other members respectfully. Do not harass, threaten, impersonate, or share another person's private information. You can report or block an account from supported screens."],
      ["Calls, rooms, and UCoins", "Calls and rooms use live audio or video only when media is available and permissions are granted. UCoins in this build are nonredeemable app credits with no cash value. Purchasing and payout are unavailable."],
      ["Development status", "This app is for local development and testing. Availability, data retention, support, dispute, and other production terms have not been approved. Do not use this draft as a final contract or submit real or sensitive personal information."],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro: "Local development draft · Not approved for public use",
    sections: [
      ["Data used in this build", "Depending on the features you use, the local app stores your phone number, country calling code, date of birth, consent record, nickname, profile details, languages, and interests. It also stores account activity such as messages, friend requests, room activity, call lifecycle metadata, safety reports, blocks, notifications, and demo-credit ledger entries."],
      ["Why it is used", "The development app uses this information to test account creation, adult eligibility checks, profile and discovery features, messaging, rooms, safety controls, and local demo-credit behavior."],
      ["Where it is handled", "Signup and account data are sent to the UOkay development API and its local PostgreSQL database. SMS delivery is not enabled. Live audio and video may be available for supported test sessions. This draft does not describe a production service or establish a third-party sharing policy."],
      ["Your controls", "Supported screens let you report or block accounts and request account deletion. Local account deletion removes account-owned records handled by the app and invalidates sessions. Copies previously exported or included in local development backups may not be removed by that action."],
      ["Retention and contact", "A production retention schedule, privacy contact, and legally reviewed privacy policy have not been approved. This local draft is informational only; do not provide real or sensitive personal information."],
    ],
  },
} satisfies Record<LegalDocument, { title: string; intro: string; sections: string[][] }>;

export function LegalDocumentSheet({ visible, document, onClose }: LegalDocumentSheetProps) {
  const content = documents[document];

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close document"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <View style={styles.draftTag}><View style={styles.draftDot} /><Text style={styles.draftText}>LOCAL DRAFT</Text></View>
              <Text style={styles.title}>{content.title}</Text>
              <Text style={styles.subtitle}>{content.intro}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close document" onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={21} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.documentBody} showsVerticalScrollIndicator>
            {content.sections.map(([heading, body]) => (
              <View key={heading} style={styles.section}>
                <Text style={styles.sectionTitle}>{heading}</Text>
                <Text style={styles.sectionBody}>{body}</Text>
              </View>
            ))}
            <View style={styles.notice}>
              <Ionicons name="information-circle-outline" size={18} color={colors.primaryPressed} />
              <Text style={styles.noticeText}>This local development draft is not legal advice and is not ready for production onboarding.</Text>
            </View>
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.doneButton}>
            <Text style={styles.doneLabel}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: { width: "100%", maxHeight: "90%", borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.white, paddingHorizontal: spacing.large, paddingBottom: spacing.large, overflow: "hidden" },
  grabber: { alignSelf: "center", width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: 10, marginBottom: 16 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 16, borderBottomWidth: 1, borderColor: colors.border },
  headerCopy: { flex: 1, gap: 6 },
  draftTag: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: colors.blueSurface },
  draftDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  draftText: { color: colors.primaryPressed, fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },
  title: { color: colors.textPrimary, fontSize: 23, fontWeight: "800" },
  subtitle: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  closeButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.blueSurface, alignItems: "center", justifyContent: "center" },
  documentBody: { paddingTop: 17, paddingBottom: 15, gap: 17 },
  section: { gap: 5 },
  sectionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  sectionBody: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 11, borderRadius: 14, backgroundColor: colors.blueSurface, borderWidth: 1, borderColor: colors.blueSurface },
  noticeText: { flex: 1, color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  doneButton: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 15, backgroundColor: colors.primary },
  doneLabel: { color: colors.white, fontSize: 14, fontWeight: "800" },
});
