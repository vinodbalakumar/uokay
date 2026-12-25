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
      ["Respect and safety", "Treat other members respectfully. Do not harass, threaten, impersonate, deceive, exploit, or share another person's private information without permission. Respect a refusal or request to end contact."],
      ["Personal information and off-platform contact", "Sharing your phone number, social handle, email, or other contact details is your choice. Do not pressure anyone to share details, move to another service, or meet in person. Share another person's information only with their express permission. Be cautious: never share one-time codes, passwords, payment details, or send money to someone simply because you met on UOkay."],
      ["Independent interactions", "UOkay provides a way for adults to connect. Each person is responsible for their own conduct, communications, and private arrangements. UOkay cannot control or guarantee the safety, identity, intentions, or actions of another person, including communications, transactions, and meetings outside the app. To the extent permitted by law, UOkay is not responsible for independent off-platform conduct merely because people first met here. This does not limit UOkay's own safety, privacy, or legal obligations, or any rights you cannot lawfully waive."],
      ["Calls, rooms, and recording", "Calls and rooms use live audio or video only when media is available and permissions are granted. Do not record, screenshot, reproduce, or share another person's voice, image, or conversation without every affected participant's prior, informed and voluntary consent and any additional consent required by applicable law. Joining a call or granting device permissions is not recording consent. Call recording is not enabled in this test build; call lifecycle metadata may be kept for safety, troubleshooting, and audit."],
      ["UCoins", "UCoins in this build are nonredeemable app credits with no cash value. Purchasing and payout are unavailable."],
      ["Reporting safety concerns and complaints", "You can leave a call, report or block an account from supported screens, and use the UOkay website Contact form for safety, privacy, or support complaints. Include only the information necessary to explain what happened. If you are in immediate danger, contact local emergency services. UOkay remains responsible for handling reports and personal data in accordance with applicable law."],
      ["Local laws and your rights", "The final terms will need country-specific review, including consumer protection, privacy, complaint handling and dispute procedures. Nothing in this draft removes any non-waivable statutory rights or remedies."],
      ["Development status", "This app is for local development and testing. The operator's verified legal and grievance contacts, availability, retention, complaint and dispute procedures, governing law, and final terms are not yet approved. Do not use this draft as a final contract or submit real or sensitive personal information."],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro: "Local development draft · Not approved for public use",
    sections: [
      ["Data used in this build", "Depending on the features you use, the local app stores your phone number, country calling code, date of birth, consent record, nickname, profile details, languages, and interests. It also stores account activity such as messages, friend requests, room activity, call lifecycle metadata, safety reports, blocks, notifications, and demo-credit ledger entries."],
      ["Why it is used", "The development app uses this information to test account creation, adult eligibility checks, profile and discovery features, messaging, rooms, safety controls, and local demo-credit behavior."],
      ["Where it is handled", "Signup and account data are sent to the UOkay development API and its local PostgreSQL database. SMS delivery is not enabled. Live audio and video may be available for supported test sessions. This draft does not describe a production service or establish a third-party sharing policy."],
      ["Call privacy and audit", "This test build does not enable call recording. Call history and audit can include participant identifiers, call timestamps, mode, status and duration, not a recording of the conversation. Safety reports and support requests can contain information you choose to provide. Any future call recording would require a separate, transparent consent process and applicable legal safeguards."],
      ["Information you choose to share", "If you give your phone number or other contact details to another member, that person may use or disclose them outside UOkay. UOkay cannot control how another service or individual handles information outside the app. Share only what you intend to disclose and never share someone else's information without permission."],
      ["Your controls", "Supported screens let you report or block accounts and request account deletion. Local account deletion removes account-owned records handled by the app and invalidates sessions. Copies previously exported or included in local development backups may not be removed by that action."],
      ["Retention and contact", "Use the UOkay website Contact form for privacy, safety or support concerns. A production retention schedule, verified operator and privacy/grievance contacts, and legally reviewed privacy policy have not been approved. Privacy rights and complaint options depend on applicable law; nothing in this draft limits those rights. Do not provide real or sensitive personal information."],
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
