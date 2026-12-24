import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sizes } from "../src/theme.ts";
import { connectColumnCount } from "../src/connect-profile-state.ts";
import { getSpinLayoutMetrics } from "../src/spin-layout.ts";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const chooser = readFileSync(new URL("../src/RandomCallTypeSheet.tsx", import.meta.url), "utf8");
const connect = readFileSync(new URL("../src/ConnectScreen.tsx", import.meta.url), "utf8");
const spin = readFileSync(new URL("../src/SpinTopBar.tsx", import.meta.url), "utf8");
const wallet = readFileSync(new URL("../src/WalletAndGifts.tsx", import.meta.url), "utf8");
const flow = readFileSync(new URL("../../../.maestro/flows/signed-in-home-profile-spin.yaml", import.meta.url), "utf8");

test("shared touch and button targets are suitable for native controls", () => {
  assert.equal(sizes.touchTarget, 48);
  assert.equal(sizes.button.minHeight, 48);
  assert.ok(sizes.button.minHeight >= sizes.touchTarget);
});

test("same-role call and primary controls share theme sizes across representative screens", () => {
  assert.match(connect, /callButton: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(app, /callButton: \{[^\n]*minHeight: sizes\.button\.minHeight/);
  assert.match(app, /button: \{ minHeight: sizes\.button\.minHeight/);
  assert.match(wallet, /button: \{ minHeight: sizes\.button\.minHeight/);
  assert.match(spin, /width: sizes\.touchTarget, height: sizes\.touchTarget/);
  assert.match(flow, /id: spin-primary-action/);
  assert.match(flow, /id: home-random-call/);
  assert.match(chooser, /callAction: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(chooser, /secondaryAction: \{[^\n]*minHeight: sizes\.touchTarget/);
  assert.match(flow, /id: random-call-audio/);
  assert.match(flow, /id: random-call-video/);
  assert.match(flow, /id: random-call-cancel/);
});

test("responsive layout contracts cover phones, tablets, and large text without fixed button heights", () => {
  assert.equal(connectColumnCount(390, 844), 1);
  assert.equal(connectColumnCount(768, 1024), 2);
  for (const [width, height, fontScale] of [[320, 640, 1], [390, 844, 1], [768, 1024, 1], [834, 1194, 1], [320, 640, 1.6], [768, 1024, 1.6]]) {
    const layout = getSpinLayoutMetrics(width, height, fontScale);
    assert.ok(layout.wheelSize > 0 && layout.wheelSize <= width, `${width}x${height}@${fontScale} wheel fits available width`);
    assert.ok(layout.horizontalPadding >= 12);
  }
  assert.doesNotMatch(connect, /callButton: \{[^\n]*height:/);
});
