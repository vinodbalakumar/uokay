const fs = require("node:fs");
const path = require("node:path");
const { withMainApplication, withDangerousMod, withXcodeProject, IOSConfig } = require("expo/config-plugins");
const source = path.join(__dirname, "call-face-presence");
const androidRegistration = "add(io.livekit.reactnative.webrtc.UOkayFacePresencePackage())";

function addAndroidPackage(contents) {
  if (contents.includes(androidRegistration)) return contents;
  const anchor = /PackageList\(this\)\.packages\.apply\s*\{/;
  if (!anchor.test(contents)) throw new Error("Could not register optional call face presence package.");
  return contents.replace(anchor, match => match + "\n          " + androidRegistration);
}

// Deliberately opt-in on a newly generated private QA build only: current normal
// builds never acquire the experimental detector or change video behavior.
module.exports = function withCallFacePresence(config) {
  if (process.env.EXPO_PUBLIC_UOKAY_FACE_GATE !== "1") return config;
  config = withMainApplication(config, mod => {
    if (mod.modResults.language !== "kt") throw new Error("Call face presence expects Kotlin MainApplication.");
    mod.modResults.contents = addAndroidPackage(mod.modResults.contents);
    return mod;
  });
  config = withDangerousMod(config, ["android", async mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, "app", "src", "main", "java", "io", "livekit", "reactnative", "webrtc");
    fs.mkdirSync(target, { recursive: true });
    fs.copyFileSync(path.join(source, "UOkayFacePresencePackage.java"), path.join(target, "UOkayFacePresencePackage.java"));
    return mod;
  }]);
  config = withDangerousMod(config, ["ios", async mod => {
    const name = IOSConfig.XcodeUtils.getProjectName(mod.modRequest.projectRoot);
    const target = path.join(mod.modRequest.platformProjectRoot, name);
    fs.copyFileSync(path.join(source, "UOkayFacePresence.m"), path.join(target, "UOkayFacePresence.m"));
    return mod;
  }]);
  return withXcodeProject(config, mod => {
    const project = mod.modResults;
    const name = IOSConfig.XcodeUtils.getProjectName(mod.modRequest.projectRoot);
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath: path.join(name, "UOkayFacePresence.m"), groupName: name, project,
    });
    return mod;
  });
};
module.exports.addAndroidPackage = addAndroidPackage;
