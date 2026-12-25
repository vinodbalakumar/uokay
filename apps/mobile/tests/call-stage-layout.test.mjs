import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sizes } from "../src/theme.ts";
const source = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const page = source.slice(source.indexOf("  const callPage ="), source.indexOf("  const reportPage ="));
const styles = source.slice(source.indexOf("const callStyles = StyleSheet.create"), source.indexOf("const s = StyleSheet.create", source.indexOf("const callStyles = StyleSheet.create")));

test("call content alone scrolls beneath a safe-area root and all call actions stay in a pinned footer", () => {
  assert.match(source, /<SafeAreaProvider>[\s\S]*?<SafeAreaView[\s\S]*?style=\{\[s\.root/);
  assert.match(page, /<View testID="call-stage-screen" style=\{callStyles.frame\}>[\s\S]*?<ScrollView testID="call-stage-scroll" style=\{callStyles.scroll\}/);
  const [content, footer] = page.split("</ScrollView>");
  assert.ok(footer);
  assert.match(footer, /testID="call-action-footer" style=\{callStyles.actionFooter\}/);
  for (const id of ["call-end-conversation", "call-accept", "call-decline", "call-cancel"]) {
    assert.doesNotMatch(content, new RegExp(`testID="${id}"`));
    assert.match(footer, new RegExp(`testID="${id}"`));
  }
  assert.match(styles, /frame: \{ flex: 1, minHeight: 0, width: "100%"/);
  assert.match(styles, /scroll: \{ flex: 1, minHeight: 0, width: "100%"/);
  assert.match(styles, /actionFooter: \{ flexShrink: 0, width: "100%"/);
  assert.doesNotMatch(styles.match(/actionFooter: \{[^\n]+/)[0], /position: "absolute"|height:/);
  for (const style of ["primaryAction", "secondaryAction", "endAction", "cancelAction"]) {
    assert.match(styles, new RegExp(`${style}: \\{[^\\n]*minHeight: Math\\.max\\(\\d+, sizes\\.touchTarget\\)`));
  }
  assert.ok(sizes.touchTarget >= 48);
});

test("pinned controls preserve call-stage actions, busy guards and media status without a recording-off card", () => {
  assert.match(page, /call\?\.status === "ENDED"[\s\S]*?<CallFeedbackScreen/);
  assert.match(page, /incomingRinging \? <>[\s\S]*?testID="call-accept"[^\n]*disabled=\{busy \|\| unavailableLegacyCall\}[^\n]*onPress=\{\(\) => void acceptIncomingCall\(\)\}/);
  assert.match(page, /call.status === "ACTIVE" \? <View testID="call-active-controls"[\s\S]*?<Pressable testID="call-end-conversation"[^\n]*disabled=\{busy\}[^\n]*onPress=\{\(\) => void stopCall\(\)\}/);
  assert.match(page, /testID="call-decline"[^\n]*disabled=\{busy\}[^\n]*onPress=\{\(\) => void stopCall\(\)\}/);
  assert.match(page, /testID="call-cancel"[^\n]*disabled=\{endingCallId === call.id\}[^\n]*onPress=\{\(\) => void stopCall\(\)\}/);
  assert.match(page, /call\.status === "ACTIVE" && call\.provider === "LIVEKIT_LOCAL"[\s\S]*?localMediaStoppedCallId !== call\.id[\s\S]*?<LiveMediaCall/);
  assert.match(page, /Calls are unavailable right now\. Please try again later\./);
  assert.doesNotMatch(page, /<CallRecordingStatusNotice|Recording off/i);
  assert.match(page, /testID="call-report-person"[^\n]*accessibilityLabel="Report this person"[^\n]*onPress=\{\(\) => startReport\(call.participant\)\}/);
});

test("legacy signaling-only active call is unavailable and cannot display billable media controls",()=>{
  assert.match(source,/const callHasMediaProvider = call\?\.provider === "LIVEKIT_LOCAL" \|\| call\?\.provider === "P2P"/);
  assert.match(source,/const unavailableLegacyCall = Boolean\(call && !callHasMediaProvider/);
  assert.match(page,/unavailableLegacyCall \? "Call unavailable"/);
  assert.match(page,/!unavailableLegacyCall && call.status === "ACTIVE" && call.startedAt \? <CallElapsed/);
  assert.match(page,/!unavailableLegacyCall && call.status === "ACTIVE" && call.provider === "LIVEKIT_LOCAL"[^\n]*<CallGiftTray/);
  assert.doesNotMatch(page,/This call is using local signaling only/);
});
