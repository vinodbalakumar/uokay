const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod, withMainApplication } = require("expo/config-plugins");
const registration = "add(WaitingOverlayPackage())";
function addPackage(contents) {
  if (contents.includes(registration)) return contents;
  const anchor = /PackageList\(this\)\.packages\.apply\s*\{/;
  if (!anchor.test(contents)) throw new Error("Waiting overlay requires Kotlin package registration.");
  return contents.replace(anchor, match => match + "\n          " + registration);
}
module.exports = function withWaitingOverlay(config) {
  // Private QA source compilation only. The runtime is separately disabled
  // until a verified backend lease is implemented.
  if (process.env.EXPO_PUBLIC_UOKAY_WAITING_OVERLAY !== "1") return config;
  config = withMainApplication(config, mod => {
    if (mod.modResults.language !== "kt") throw new Error("Waiting overlay requires Kotlin MainApplication.");
    mod.modResults.contents = addPackage(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, ["android", async mod => {
    if (mod.android?.package !== "com.uokay.app") throw new Error("Unexpected UOkay Android package");
    const dest = path.join(mod.modRequest.platformProjectRoot,"app","src","main","java","com","uokay","app");
    fs.mkdirSync(dest,{recursive:true});
    fs.copyFileSync(path.join(__dirname,"WaitingOverlayPackage.kt"),path.join(dest,"WaitingOverlayPackage.kt"));
    return mod;
  }]);
};
module.exports.addPackage = addPackage;
