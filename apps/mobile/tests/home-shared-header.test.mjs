import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../App.tsx");
const badge = read("../src/UCoinHeaderBadge.tsx");
const connect = read("../src/ConnectScreen.tsx");
const nearby = read("../src/NearbyFriendsScreen.tsx");
const banner = read("../src/HomeSpinBanner.tsx");
const layout = read("../src/ucoin-header-layout.ts");
import { getUCoinHeaderMetrics, getHomeCoinHeaderLayout } from "../src/ucoin-header-layout.ts";
import { getHomeSpinBannerLayout } from "../src/home-spin-banner-layout.ts";
import { colors } from "../src/theme.ts";
test("Home, Connect, and UOkay use one wallet badge while Live Radio uses a plus", () => {
  for (const id of ["home-open-wallet"]) assert.match(app, new RegExp(`<UCoinHeaderBadge testID="${id}" balance=\\{demoBalance\\} balanceLoading=\\{balanceLoading\\} balanceError=\\{balanceError\\}`));
  const group = app.slice(app.indexOf("const roomsPage ="), app.indexOf("const flirtRoomsPage ="));
  assert.doesNotMatch(group, /UCoinHeaderBadge|groups-open-wallet/);
  assert.match(group, /group-radio-create/);
  for (const [screen, id] of [[connect, "connect-open-wallet"], [nearby, "nearby-open-wallet"]]) {
    assert.match(screen, new RegExp(`<UCoinHeaderBadge testID="${id}" balance=\\{props.balance\\} balanceLoading=\\{props.balanceLoading\\} balanceError=\\{props.balanceError\\}`));
    assert.doesNotMatch(screen, />Demo UCoins<|balancePill:|balanceUnit:/);
  }
  assert.match(badge, /if \(metrics.unavailable\)/);
  assert.match(layout, /balance\.toLocaleString\(\)/);
  assert.match(badge, /UCoins, no cash value/);
  assert.match(badge, /backgroundColor: colors\.pinkSurface/);
  assert.match(badge, /minHeight: sizes\.touchTarget/);
  assert.match(badge, /onPress=\{onRetryBalance\}/);
  assert.match(badge, /onPress=\{onOpenWallet\}/);
  assert.doesNotMatch(badge, /balance \?\? 0|>Demo UCoins</);
  assert.match(app, /testID="home-open-updates"[^\n]*onPress=\{\(\) => setScreen\("notifications"\)\}/);
  assert.match(app, /home-open-wallet[\s\S]*?home-open-updates[\s\S]*?accessibilityLabel="Settings"/);
});
test("premium Home Spin banner uses one theme-based motif and preserves real availability and click handling", () => {
  assert.match(app, /<HomeSpinBanner subtitle=\{spinBannerSubtitle\} actionLabel=\{spinBannerActionLabel\} onOpen=/);
  assert.match(banner, /testID="home-spin-navigation"/);
  assert.match(banner, /<RewardWheelArt \/>/);
  assert.match(banner, /\{subtitle\}/);
  assert.match(banner, /\{actionLabel\}/);
  assert.doesNotMatch(banner, /flexWrap: "wrap"|DAILY REWARDS|chevron-forward/);
  // Keep the original compact row, with responsive space for readable copy and decorative art.
  assert.match(banner, /banner: \{ width: "100%", minHeight: 82, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, backgroundColor: colors\.pinkSurface/);
  assert.match(banner, /art: \{ width: 58, height: 58, alignItems: "center", justifyContent: "center", borderRadius: 29, backgroundColor: colors\.white/);
  assert.match(banner, /copy: \{ flex: 1, minWidth: 0, gap: 3/);
  assert.match(banner, /action: \{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center"/);
  assert.match(banner, /actionPill: \{ minHeight: 34, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999/);
  assert.match(banner, /actionLabel: \{ color: colors\.white, fontSize: 13, fontWeight: "800"/);
  assert.match(banner, /<View style=\{styles.titleRow\}>[\s\S]*?<RewardGiftArt compact=\{layout\.gift === "compact"\} \/>[\s\S]*?<\/View>\s*<Text testID="home-spin-subtitle"/);
  assert.equal((banner.match(/<RewardGiftArt\b/g) ?? []).length, 1);
  assert.doesNotMatch(banner, /layout\.gift !==|layout\.gift === "none"/);
  assert.match(banner, /compactRewardArt: \{ width: 32, height: 28/);
  assert.match(banner, /rewardArt: \{ width: 48, height: 42/);
  assert.match(banner, /testID="home-spin-subtitle" style=\{styles.subtitle\}>\{subtitle\}/);
  assert.doesNotMatch(banner, /numberOfLines|ellipsizeMode|allowFontScaling=\{false\}|subtitle: \{[^\n]*lineHeight/);
  assert.match(banner, /onLayout=\{event => setMeasuredWidth\(event.nativeEvent.layout.width\)\}/);
  assert.match(banner, /bannerStacked: \{ flexDirection: "column"/);
  assert.match(banner, /source=\{require\("\.\.\/assets\/home-spin-wheel\.png"\)\} resizeMode="contain" accessible=\{false\}/);
  assert.match(banner, /wheelImage: \{ width: 58, height: 58 \}/);
  const artwork=readFileSync(new URL("../assets/home-spin-wheel.png",import.meta.url));
  assert.equal(artwork.length,1811134);
  assert.equal(createHash("sha256").update(artwork).digest("hex"),"858a46627c4bb62c7f8ddac7956c45c900ace1ffb2aeb2fc53706d331da07232");
  assert.equal(artwork.readUInt32BE(16),1254);
  assert.equal(artwork.readUInt32BE(20),1254);
  assert.equal(artwork[25],6, "PNG preserves RGBA alpha channel");
  assert.equal((banner.match(/<Pressable\b/g) ?? []).length, 1, "whole card remains the accessible touch target");
  for (const viewport of [280, 320, 360, 390, 430, 768, 1024]) {
    for (const scale of [1, 1.3, 1.5, 2, 3]) {
      const card = Math.min(viewport, viewport >= 840 ? 760 : 600) - 36;
      const layout = getHomeSpinBannerLayout(card, scale);
      if (layout.stacked) {
        assert.equal(layout.gift, "compact");
        assert.ok(card - 24 - 58 - 9 - 32 - 4 > 0, "title can wrap beside fixed gift; subtitle retains the entire copy width");
      } else {
        const copyWidth = card - 24 - 58 - 18 - Math.max(84, 70 * scale + 24);
        assert.ok(copyWidth >= 110 * scale);
        assert.ok(copyWidth - (layout.gift === "full" ? 48 : 32) - 4 > 0);
      }
    }
  }
  assert.deepEqual(getHomeSpinBannerLayout(284, 1), { stacked: true, gift: "compact" });
  assert.deepEqual(getHomeSpinBannerLayout(354, 1), { stacked: false, gift: "compact" });
  assert.deepEqual(getHomeSpinBannerLayout(564, 1), { stacked: false, gift: "full" });
  assert.deepEqual(getHomeSpinBannerLayout(354, 2), { stacked: true, gift: "compact" });
  assert.doesNotMatch(banner, /MiniRewardArt|1000 UCoins|guarantee/i);
  assert.doesNotMatch(app, /MiniRewardArt|MiniSpinWheel/);
});


test("actual 390pt collapsed 44pt badge regression reserves numeric space and keeps icon/plus distinct", () => {
  const m = getUCoinHeaderMetrics(835, false, "", true, 1);
  assert.equal(m.display, "835");
  assert.equal(m.exact, "835");
  assert.equal(m.unavailable, false);
  assert.ok(m.amountWidth >= 28);
  assert.ok(m.badgeWidth > 80, "observed 44pt was too small for icon, number, plus");
  const home = getHomeCoinHeaderLayout(390 - 36, m.badgeWidth, true);
  assert.equal(home.stacked, false);
  assert.ok(home.leftWidth + home.logoWidth + home.controlsWidth + 14 <= 390 - 36);
  assert.match(badge, /target: \{ minHeight: sizes\.touchTarget, maxWidth: "100%", flexShrink: 0/);
  assert.match(badge, /balanceValue: \{[^\n]*flexShrink: 0/);
  assert.match(badge, /balanceAmount: \{[^\n]*flexShrink: 0/);
  assert.match(badge, /width: metrics.amountWidth/);
  assert.match(badge, /width: metrics.badgeWidth/);
  assert.match(badge, /addCoinsButton: \{ width: 26, height: 26, flexShrink: 0/);
  assert.doesNotMatch(app, /homeHeaderActionsWidth|homeHeaderSideWidth/);
  assert.match(app, /getHomeCoinHeaderLayout\(/);
  assert.match(app, /width: homeHeaderLayout.leftWidth/);
});

test("small phones, increased text and tablets reserve amount widths without fabricating balances", () => {
  for (const width of [280, 320, 390, 430, 768, 1024]) {
    for (const scale of [1, 1.3, 1.5, 2]) {
      const compact = width < 520;
      const available = Math.min(width, width >= 840 ? 760 : 600) - 36;
      for (const balance of [0, 1, 835, 12345, 1234567890]) {
        const m = getUCoinHeaderMetrics(balance, false, "", compact, scale);
        const h = getHomeCoinHeaderLayout(available, m.badgeWidth, compact);
        assert.equal(m.unavailable, false);
        assert.equal(m.exact, balance.toLocaleString());
        assert.ok(m.display.length > 0);
        assert.ok(m.badgeWidth > m.amountWidth + m.iconSize + 26);
        if (h.stacked) assert.ok(h.controlsWidth <= available, "controls fit their own row");
        else assert.ok(h.leftWidth + h.logoWidth + h.controlsWidth + 14 <= available, "all header items fit without overlap");
      }
    }
  }
  assert.equal(getUCoinHeaderMetrics(0, false, "", true).display, "0");
  assert.equal(getUCoinHeaderMetrics(null, true, "", true).display, "…");
  assert.equal(getUCoinHeaderMetrics(null, false, "", true).display, "—");
  assert.equal(getUCoinHeaderMetrics(835, false, "Offline", true).display, "—");
  assert.match(badge, /maxFontSizeMultiplier=\{1.5\}/);
});

test("Home and Connect render one colorful location pin and an honest neutral fallback", () => {
  for(const source of [app,connect]){
    assert.match(source,/const location = cardLocationPresentation\(profile.showLocation, profile.locationName\)/);
    assert.match(source,/name="location" size=\{15\} color=\{colors.primaryButton\}/);
    assert.match(source,/location.approximate\?<Text>Approx. <\/Text>/);
    assert.match(source,/numberOfLines=\{metadataLines\}[^\n]*?\{location.text\}/);
    assert.match(source,/Location not available/);
    assert.match(source,/name="globe-outline" size=\{15\} color=\{colors.secondary\}/);
  }
  // The narrow Home rail uses the complete city alone, preserving the full
  // approximate accessibility disclosure; Connect keeps its wider visible qualifier.
  const homeCard=app.slice(app.indexOf("const HomeProfileCard"),app.indexOf("function relativeCallDate"));
  assert.match(homeCard,/accessible accessibilityLabel=\{location.accessibilityLabel\}/);
  assert.match(homeCard,/<Text numberOfLines=\{metadataLines\} adjustsFontSizeToFit minimumFontScale=\{0\.85\} style=\{homeCardStyles.languages\}>\{location.approximate\?<Text>Approx\. <\/Text>:null\}<Text translateContent=\{false\}>\{location.text\}<\/Text><\/Text>/);
  assert.match(homeCard,/location.approximate\?<Text>Approx\. <\/Text>/);
  assert.match(connect,/location.approximate\?<Text>Approx. <\/Text>/);
  assert.match(homeCard,/metadataSlot, \{ minHeight: metadataHeight \}/);
  for (const path of ["../src/SessionsScreen.tsx", "../src/HomeFavouritesRail.tsx"]) {
    assert.doesNotMatch(read(path), /Location not shared|Location unavailable|location-outline/);
  }

});

test("Home and Connect reserve silent metadata space and align call actions without fixed card heights", () => {
  assert.match(app, /const metadataLines = profileMetadataLineCount\(fontScale\)/);
  assert.match(app, /profileMetadataSlotHeight\(17, metadataLines, fontScale\)/);
  assert.match(app, /<View style=\{\[homeCardStyles.metadataSlot, \{ minHeight: metadataHeight \}\]\}>\{location \?/);
  assert.match(app, /<View style=\{\[homeCardStyles.metadataSlot, \{ minHeight: metadataHeight \}\]\}>\{profile.languages.length \?/);
  assert.match(app, /actions: \{ marginTop: "auto", minHeight: 44/);
  assert.match(connect, /const metadataLines = profileMetadataLineCount\(fontScale\)/);
  assert.match(connect, /profileMetadataSlotHeight\(16, metadataLines, fontScale\)/);
  assert.match(connect, /<View style=\{\[styles.metadataSlot, styles.locationSlot, \{ minHeight: locationHeight \}\]\}>\{location \?/);
  assert.match(connect, /<View style=\{\[styles.metadataSlot, styles.languageSlot, \{ minHeight: languageHeight \}\]\}>\{profile.languages.length \?/);
  assert.match(connect, /<View style=\{\[styles.metadataSlot, \{ minHeight: interestsHeight \}\]\}>\{profile.interests.length \?/);
  assert.match(connect, /callRow: \{ marginTop: "auto"/);
  assert.match(connect, /interestChip: \{[^\n]*flexShrink: 1/);
});

test("one premium UCoin vector mark is readable at existing sizes and is decorative around real balances/rates", () => {
  const component = badge.slice(badge.indexOf("export function UCoinIcon"), badge.indexOf("export function UCoinHeaderBadge"));
  assert.match(component, /const mark = colors.ucoinMark/);
  assert.match(component, /width: size, height: size, flexShrink: 0/);
  assert.match(component, /accessibilityElementsHidden importantForAccessibility="no-hide-descendants"/);
  assert.match(component, /<Svg width=\{size\} height=\{size\} viewBox="0 0 24 24" accessible=\{false\}/);
  assert.match(component, /<Circle[^\n]*fill=\{mark.rim\}/);
  assert.match(component, /<Circle[^\n]*fill=\{mark.face\} stroke=\{mark.innerRing\}/);
  assert.match(component, /<Path[^\n]*stroke=\{mark.glyph\} strokeWidth=\{2.35\}/);
  assert.doesNotMatch(component, /<Text|<Ionicons|LinearGradient|id="/);
  const luminance = hex => {
    const channel = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * channel[0] + .7152 * channel[1] + .0722 * channel[2];
  };
  assert.ok((luminance(colors.ucoinMark.face) + .05) / (luminance(colors.ucoinMark.glyph) + .05) >= 7);
  assert.match(connect, /<UCoinIcon size=\{12\}\/>/);
  for (const [path, size] of [["../src/SessionsScreen.tsx", 16], ["../src/SpinTopBar.tsx", 20], ["../src/SpinHistoryScreen.tsx", 42], ["../src/CallGiftTray.tsx", 15]]) {
    const source = read(path);
    assert.match(source, new RegExp(`<UCoinIcon size=\\{${size}\\} \\/>`));
    assert.doesNotMatch(source, /name="ellipse"[^\n]*colors.coins|>U<\/Text>/);
  }
  assert.match(app, /accessibilityLabel="Open UCoin balance"[^\n]*<UCoinIcon size=\{20\} \/>[^\n]*demoBalance.toLocaleString\(\)/);
  assert.match(badge, /metrics.exact\} UCoins, no cash value/);
});
