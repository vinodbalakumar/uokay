import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const login = readFileSync(new URL("../src/LoginScreen.tsx", import.meta.url), "utf8");

test("new authentication and successful logout clear login fields and retain device region defaults", () => {
  const reset = app.split("const resetAuthForm = useCallback(() => {")[1].split("}, []);")[0];
  for (const call of ['setPhone("");', 'setOtp("");', "setPending(null);", "setQaCredentialMode(false);", "setAgeOK(false);", "setTermsOK(false);", "setPrivacyOK(false);", "setRegionCode(getDeviceRegionCode());", 'setMessage("");', "setError(false);"]) {
    assert.ok(reset.includes(call), call);
  }
  assert.match(app, /await clearSession\(\);[\s\S]{0,180}resetAuthForm\(\);\s*sessionRef\.current = null;\s*setSession\(null\)/);
  assert.match(app, /onGetStarted=\{\(\) => \{ resetAuthForm\(\); setScreen\("auth"\); \}\}/);
  assert.match(app, /accessibilityLabel="Change number" onPress=\{\(\) => \{ setOtp\(""\); setScreen\("auth"\); \}\}/);
});

test("login phone input opts out of operating system autofill", () => {
  const phone = login.split('label="Phone number"')[1].split("/>")[0];
  for (const value of ['autoComplete="off"', 'textContentType="none"', 'importantForAutofill="no"']) assert.ok(phone.includes(value), value);
});
