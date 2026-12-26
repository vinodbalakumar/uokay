import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { sizes } from "../src/theme.ts";
import { getConnectCenteredHeaderLayout, getUCoinHeaderMetrics } from "../src/ucoin-header-layout.ts";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const connect = readFileSync(new URL("../src/ConnectScreen.tsx", import.meta.url), "utf8");
const feedback = readFileSync(new URL("../src/CallFeedbackScreen.tsx", import.meta.url), "utf8");

test("Random controls compact to platform touch minimum with differentiated modes and server rates", () => {
  assert.ok(sizes.touchTarget >= 48);
  assert.match(connect, /matchButton: \{[^\n]*minHeight:sizes\.touchTarget[^\n]*alignItems:"stretch"/);
  assert.match(connect, /matchPill: \{[^\n]*minHeight:40[^\n]*paddingVertical:3[^\n]*borderRadius:20/);
  assert.match(connect, /callButton: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(connect, /callPill: \{[^\n]*minHeight: 32[^\n]*borderRadius: 16/);
  assert.match(connect, /callDisabled: \{ backgroundColor: colors\.offlineSurface, borderColor: colors\.border \}/);
  assert.match(connect, /enabled && !disabled \? mode === "AUDIO"/);
  assert.match(connect, /rate!==undefined\?`\$\{rate\} UCoins per minute`/);
  assert.match(connect, /<UCoinIcon size=\{12\}\/><Text style=\{styles.matchRate\}>\{rate\}\/min<\/Text>/);
  assert.doesNotMatch(connect, /\$\{rate\} UCoins\/min/);
  const badge=readFileSync(new URL("../src/UCoinHeaderBadge.tsx",import.meta.url),"utf8");
  assert.match(badge,/export function UCoinIcon/);
  assert.match(badge,/<UCoinIcon size=\{metrics.iconSize\}\s*\/>/);
  assert.match(connect, /matchAudio: \{[^\n]*backgroundColor:colors\.pinkSurface/);
  assert.match(connect, /matchVideo: \{[^\n]*backgroundColor:colors\.blueSurface/);
  assert.match(connect, /matchDisabled: \{ backgroundColor:colors\.offlineSurface/);
  assert.match(connect, /pricing\?\.ratesPerMinute\[mode\]/);
  assert.match(connect, /Boolean\(pricing && !pricing.billingEnabled\)/);
  assert.match(connect, /accessibilityState=\{\{disabled:!enabled\}\} disabled=\{!enabled\} onPress=\{\(\)=>props\.onMatch\(mode\)\}/);
});
test("Halo pulse is only pending foreground; reduced motion fails closed and cleanup stops animation", () => {
  assert.match(app, /<CallStageHalos enabled=\{appIsForeground && \(call\.status === "QUEUED" \|\| call\.status === "RINGING"\)\}/);
  const pulse = app.slice(app.indexOf("function CallStageHalos"), app.indexOf("const callStyles = StyleSheet.create"));
  assert.match(pulse,/useState\(true\)/);
  assert.match(pulse,/AccessibilityInfo\.isReduceMotionEnabled/);
  assert.match(pulse,/reduceMotionChanged/);
  assert.match(pulse,/subscription\.remove\(\)/);
  assert.match(pulse,/if \(!enabled \|\| reducedMotion\) return/);
  assert.equal((pulse.match(/duration: 1500, useNativeDriver: true, isInteraction: false/g)||[]).length,2);
  assert.match(pulse,/animation\.stop\(\); pulse\.stopAnimation\(\); pulse\.setValue\(0\)/);
  assert.equal((pulse.match(/pointerEvents="none" accessible=\{false\}/g)||[]).length,2);
});
test("feedback actions are aligned separate readable controls with unchanged safety callbacks", () => {
  assert.match(feedback, /testID="call-feedback-submit"[^\n]*disabled=\{saving\} onPress=\{\(\) => void submit\(\)\}/);
  assert.match(feedback, /testID="call-feedback-skip"[^\n]*onPress=\{onDone\}/);
  assert.match(feedback, /testID="call-feedback-report"[^\n]*onPress=\{onReport\}/);
  assert.match(feedback, /testID="call-feedback-block"[^\n]*onPress=\{onBlock\}/);
  assert.match(feedback, /submit: \{[^\n]*minHeight: 50/);
  assert.match(feedback, /skipButton: \{[^\n]*minHeight: 50/);
  assert.match(feedback, /safetyButton: \{[^\n]*minHeight: 48/);
  assert.match(feedback, /safetyActions: \{[^\n]*borderTopWidth/);
  assert.match(feedback, /flexAction: \{[^\n]*marginTop: 0/);
});

test("Connect keeps the original logo centered across narrow, large-font and tablet widths", () => {
  let stackedCases=0, inlineCases=0;
  for (const screenWidth of [240, 320, 360, 390, 430, 768, 1024]) {
    const available=Math.min(screenWidth,980)-32;
    for (const balance of [null, 165, 835, 999999999]) for (const scale of [1,1.5,2]) {
      const badge=getUCoinHeaderMetrics(balance,false,"",screenWidth<390,scale,false);
      const layout=getConnectCenteredHeaderLayout(available,badge.badgeWidth);
      const centerRoom=available-2*layout.reservedSideWidth-2*layout.gap;
      assert.ok(centerRoom>=layout.logoWidth);
      assert.equal(layout.reservedSideWidth+layout.gap+centerRoom/2,available/2);
      assert.ok(layout.logoWidth>=48);
      assert.equal(layout.actionsWidth,100);
      if (layout.actionsBelow) {
        assert.equal(layout.reservedSideWidth,0);
        assert.ok(layout.stacked);
        assert.ok(available>=layout.actionsWidth);
      } else if (layout.stacked) {
        stackedCases++;
        assert.equal(layout.reservedSideWidth,layout.actionsWidth);
        assert.ok(46+8+badge.badgeWidth<=available);
      } else {
        inlineCases++;
        assert.ok(layout.reservedSideWidth>=46+8+badge.badgeWidth);
      }
    }
  }
  assert.ok(stackedCases>0&&inlineCases>0);
  assert.equal((connect.match(/width: centeredHeader\.reservedSideWidth/g)||[]).length,2);
  assert.match(connect,/testID="connect-centered-logo"[^\n]*<UOkayLogo width=\{centeredHeader\.logoWidth\}/);
  assert.match(connect,/centeredHeader\.stacked \? accountControls : null/);
  assert.match(connect,/testID="connect-join-calls"[^\n]*onPress=\{props.onOpenWaitingRoom\}/);
  assert.match(connect,/joinPlus:\{width:sizes\.touchTarget,height:sizes\.touchTarget/);
  assert.match(connect,/joinPlusPill:\{width:30,height:30/);
  assert.match(connect,/testID="connect-own-profile"/);
  assert.match(connect,/testID="connect-open-wallet"/);
  assert.match(connect,/testID="connect-customize"/);
  assert.equal((connect.match(/testID="connect-customize"/g)||[]).length,1);
  const actions=connect.slice(connect.indexOf('const headerActions ='),connect.indexOf('const header ='));
  assert.match(actions,/testID="connect-header-actions"/);
  assert.match(actions,/testID="connect-customize"[^\n]*accessibilityLabel="Customize"[^\n]*accessibilityState=\{\{expanded:filtersOpen\}\} onPress=\{toggleCustomize\}/);
  assert.match(actions,/testID="connect-join-calls"[^\n]*onPress=\{props.onOpenWaitingRoom\}/);
  assert.match(connect,/customize: \{ width: sizes.touchTarget, minHeight: sizes.touchTarget/);
  assert.match(connect,/centeredHeader\.actionsBelow \? null : headerActions/);
  assert.match(connect,/centeredHeader\.actionsBelow \? <View style=\{styles.wrappedHeaderActions\}>\{headerActions\}/);
  assert.doesNotMatch(connect,/connect-conversation-starters|onOpenConversationStarters|conversationEntry/);
});

test("Connect profile interests separate and wrap while compact call visuals keep full touch targets",()=>{
  assert.match(connect,/interests: \{[^}]*flexWrap: "wrap"[^}]*columnGap: 4[^}]*rowGap: 4/);
  assert.match(connect,/profileMetadataSlotHeight\(14, roomyInterests \? 2 : 1, fontScale, roomyInterests \? 16 : 8\)/);
  assert.match(connect,/profile.interests.slice\(0, 2\).map\(interest =>/);
  assert.match(connect,/translateContent=\{false\} accessibilityLabel=\{interest\} numberOfLines=\{1\} style=\{styles.interestText\}/);
  assert.match(connect,/cardBody: \{[^}]*gap: 5/);
  assert.match(connect,/locationSlot: \{[^}]*backgroundColor: colors\.pinkSurfaceSoft/);
  assert.match(connect,/languageSlot: \{[^}]*backgroundColor: colors\.blueSurface/);
  assert.match(connect,/callRow: \{[^}]*gap: 5[^}]*paddingTop: 0/);
  assert.match(connect,/callButton: \{[^}]*minHeight: sizes.touchTarget/);
  assert.match(connect,/callPill: \{[^}]*minHeight: 32/);
  assert.match(connect,/matchPill: \{[^}]*minHeight:40/);
});


test("call stage distinguishes a compact video identity from the centered voice stage", () => {
  const page = app.slice(app.indexOf("const callPage ="), app.indexOf("const reportPage ="));
  assert.match(page, /call\.mode === "VIDEO" \? "Video call" : "Audio call"/);
  assert.match(page, /!activeVideoSurface \? <View style=\{callStyles.hero\}/);
  assert.match(page, /activeVideoSurface \? <Avatar profile=\{call.participant\} size=\{44\}/);
  assert.match(page, /activeVideoSurface && callStyles.videoIdentity/);
  assert.match(page, /activeVideoSurface && callStyles.videoMedia/);
  assert.match(app, /videoIdentity: \{[^\n]*flexDirection: "row"/);
  assert.match(app, /videoMedia: \{[^\n]*flexGrow: 1[^\n]*minHeight: 300/);
  assert.match(app, /heroHaloOuterVideo: \{[^\n]*colors.blueBorder/);
  assert.doesNotMatch(page, /Recording off|Check the media status below|Track status/);
});

test("call dock remains direct, state-aware and accessible for phones and large text", () => {
  const footer = app.slice(app.indexOf('testID="call-action-footer"'), app.indexOf("const reportPage ="));
  assert.match(app, /callControlsRoomy = width < 340 \|\| fontScale >= 1.5/);
  assert.match(app, /mediaActionRoomy: \{ flexBasis: "43%", flexGrow: 0/);
  assert.match(app, /activeControls: \{[^\n]*flexWrap: "wrap"/);
  assert.match(footer, /accessibilityLabel=\{mediaFooter\?\.speakerEnabled \? "Turn speaker off" : "Turn speaker on"\}/);
  assert.match(footer, /onPress=\{\(\) => mediaFooter\?\.toggleSpeaker\(\)\}/);
  assert.match(footer, /mediaFooter\?\.speakerEnabled && callStyles.controlCircleSelected/);
  assert.match(footer, /mediaFooter\?\.speakerEnabled \? "Speaker on" : "Speaker"/);
  assert.match(footer, /mediaFooter\?\.toggleMicrophone\(\)/);
  assert.match(footer, /mediaFooter\?\.toggleCamera\(\)/);
  assert.match(footer, /testID="call-end-conversation"[^\n]*onPress=\{\(\) => void stopCall\(\)\}/);
  assert.doesNotMatch(footer, /<Modal|ActionSheet|earphones|audio output chooser/i);
});
