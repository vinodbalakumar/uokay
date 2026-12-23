import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { AD_VIEW_LIMIT, AD_WINDOW_MS, ADMOB_TEST_UNITS, parseAdMobCallback, sameAdUnit, verifyAdMobSignature } from "../src/spin-admob-ssv.ts";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pem = publicKey.export({ format: "pem", type: "spki" });
const attemptId = "cbedab35-e37c-4e60-84af-caa55d80427c";
const timestamp = 1798006000000;
const prefix = `ad_network=5450213213286189855&ad_unit=5224354917&custom_data=${attemptId}&reward_amount=1&reward_item=ad%20spin&timestamp=${timestamp}&transaction_id=18fa792de1bca816048293fc71035638`;
const makeUrl = (query, signedQuery = query) => {
  const signature = sign("sha256", Buffer.from(decodeURIComponent(signedQuery), "utf8"), privateKey).toString("base64url");
  return `/api/v1/spin/ad/admob-ssv?${query}&signature=${signature}&key_id=12345`;
};

test("Google-style exact raw query signed with a synthetic ECDSA key", () => {
  const parsed = parseAdMobCallback(makeUrl(prefix));
  assert.equal(parsed.receipt.attemptId, attemptId);
  assert.equal(parsed.receipt.rewardedAt.getTime(), timestamp);
  assert.equal(parsed.receipt.adUnit, "5224354917");
  assert.equal(parsed.signed, decodeURIComponent(prefix));
  assert.equal(verifyAdMobSignature(parsed, pem), true);
});
test("tampering with a percent escape, reordered or added field invalidates signature", () => {
  for (const altered of [prefix.replace("ad%20spin", "ad+spin"), prefix.split("&").reverse().join("&"), prefix + `&user_id=${attemptId}`]) {
    assert.equal(verifyAdMobSignature(parseAdMobCallback(makeUrl(altered, prefix)), pem), false);
  }
});
test("duplicate parameters, unsigned fields, missing nonce, malformed timestamps and mismatched opaque identity rejected", () => {
  for (const query of [
    prefix + "&ad_unit=1712485313",
    prefix.replace("ad%20spin", "ad%26ad_unit%3D1712485313"),
    prefix.replace("custom_data=", "bad_data="),
    prefix.replace(String(timestamp), "1"),
    prefix + "&user_id=wrong",
  ]) assert.throws(() => parseAdMobCallback(makeUrl(query)));
  assert.throws(() => parseAdMobCallback(makeUrl(prefix) + "&reward_amount=1000"));
});
test("ad unit bound to exact server-issued platform and 10 verified views / 24 h", () => {
  assert.equal(sameAdUnit(ADMOB_TEST_UNITS.android, "5224354917"), true);
  assert.equal(sameAdUnit(ADMOB_TEST_UNITS.ios, "5224354917"), false);
  assert.equal(sameAdUnit(ADMOB_TEST_UNITS.android, "ca-app-pub-1111111111111111/5224354917"), false);
  assert.equal(AD_VIEW_LIMIT, 10);
  assert.equal(AD_WINDOW_MS, 86400000);
});
