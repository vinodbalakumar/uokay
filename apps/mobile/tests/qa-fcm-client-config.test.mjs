import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import config from "../app.config.js";

test("QA FCM config is opt-in and rejects the wrong project, package, or server credentials", () => {
  const root = mkdtempSync(join(tmpdir(), "uokay-fcm-config-"));
  const old = process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE;
  const app = { android: { package: "com.uokay.app" }, ios: { bundleIdentifier: "com.uokay.app" } };
  const file = join(root, "firebase-client.json");
  const fixture = { project_info: { project_id: "uokay-qa" }, client: [{ client_info: { mobilesdk_app_id: "fixture", android_client_info: { package_name: "com.uokay.app" } }, api_key: [{ current_key: "fixture" }] }] };
  try {
    delete process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE;
    assert.equal(config({ config: app }), app);
    process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE = file;
    assert.throws(() => config({ config: app }), /unavailable/);
    writeFileSync(file, JSON.stringify({ ...fixture, project_info: { project_id: "another-project" } }));
    assert.throws(() => config({ config: app }), /does not match/);
    writeFileSync(file, JSON.stringify({ ...fixture, private_key: "never embed" }));
    assert.throws(() => config({ config: app }), /does not match/);
    writeFileSync(file, JSON.stringify(fixture));
    assert.throws(() => config({ config: { android: { package: "other" } } }), /does not match/);
    const resolved = config({ config: app });
    assert.equal(resolved.android.googleServicesFile, file);
    assert.equal(resolved.ios, app.ios);
    assert.equal(app.android.googleServicesFile, undefined);
  } finally {
    if (old === undefined) delete process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE;
    else process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE = old;
    rmSync(root, { recursive: true, force: true });
  }
});
