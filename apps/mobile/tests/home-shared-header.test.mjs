import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../App.tsx");
const badge = read("../src/UCoinHeaderBadge.tsx");
const connect = read("../src/ConnectScreen.tsx");
const nearby = read("../src/NearbyFriendsScreen.tsx");
const banner = read("../src/HomeSpinBanner.tsx");
test("Home, Connect, Groups, and UOkay use one wallet badge and the real shared QA balance", () => {
  for (const id of ["home-open-wallet", "groups-open-wallet"]) assert.match(app, new RegExp(`<UCoinHeaderBadge testID="${id}" balance=\\{demoBalance\\} balanceLoading=\\{balanceLoading\\} balanceError=\\{balanceError\\}`));
  for (const [screen, id] of [[connect, "connect-open-wallet"], [nearby, "nearby-open-wallet"]]) {
    assert.match(screen, new RegExp(`<UCoinHeaderBadge testID="${id}" balance=\\{props.balance\\} balanceLoading=\\{props.balanceLoading\\} balanceError=\\{props.balanceError\\}`));
    assert.doesNotMatch(screen, />Demo UCoins<|balancePill:|balanceUnit:/);
  }
  assert.match(badge, /if \(balanceError \|\| balance === null\)/);
  assert.match(badge, /balance\.toLocaleString\(\)/);
  assert.match(badge, /QA credits, not cash/);
  assert.match(badge, /backgroundColor: colors\.pinkSurface/);
  assert.match(badge, /minHeight: sizes\.touchTarget/);
  assert.match(badge, /onPress=\{onRetryBalance\}/);
  assert.match(badge, /onPress=\{onOpenWallet\}/);
  assert.doesNotMatch(badge, /balance \?\? 0|>Demo UCoins</);
});
test("premium Home Spin banner uses one theme-based motif and preserves real availability and click handling", () => {
  assert.match(app, /<HomeSpinBanner subtitle=\{spinBannerSubtitle\} actionLabel=\{spinBannerActionLabel\} onOpen=/);
  assert.match(banner, /testID="home-spin-navigation"/);
  assert.match(banner, /<RewardWheelArt \/>/);
  assert.match(banner, /\{subtitle\}/);
  assert.match(banner, /\{actionLabel\}/);
  assert.match(banner, /minHeight: sizes\.touchTarget/);
  assert.match(banner, /flexWrap: "wrap"/);
  assert.match(banner, /colors\.spinGold/);
  assert.doesNotMatch(banner, /MiniRewardArt|1000 UCoins|guarantee/i);
  assert.doesNotMatch(app, /MiniRewardArt|MiniSpinWheel/);
});
