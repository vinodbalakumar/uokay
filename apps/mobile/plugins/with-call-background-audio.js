const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withMainApplication, withDangerousMod } = require('expo/config-plugins');

const serviceName = '.CallBackgroundAudioService';

function addManifest(manifest) {
  const application = manifest.manifest.application?.[0];
  if (!application) throw new Error('UOkay background audio requires Android application manifest.');
  application.service ??= [];
  const service = {
    $: {
      'android:name': serviceName,
      'android:exported': 'false',
      'android:foregroundServiceType': 'microphone|mediaPlayback',
      'android:stopWithTask': 'true',
    },
  };
  const existing = application.service.findIndex(item => item.$['android:name'] === serviceName);
  if (existing >= 0) application.service[existing] = service;
  else application.service.push(service);
  return manifest;
}

function addPackage(contents) {
  if (contents.includes('add(CallBackgroundAudioPackage())')) return contents;
  const anchor = /PackageList\(this\)\.packages\.apply\s*\{/;
  if (!anchor.test(contents)) throw new Error('Could not register UOkay call background audio package.');
  return contents.replace(anchor, match => match + '\n          add(CallBackgroundAudioPackage())');
}

module.exports = function withCallBackgroundAudio(config) {
  config = withAndroidManifest(config, mod => {
    mod.modResults = addManifest(mod.modResults);
    return mod;
  });
  config = withMainApplication(config, mod => {
    if (mod.modResults.language !== 'kt') throw new Error('UOkay background audio expects Kotlin MainApplication.');
    mod.modResults.contents = addPackage(mod.modResults.contents);
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const androidPackage = mod.android?.package;
    if (androidPackage !== 'com.uokay.app') throw new Error('Unexpected Android app package for call background audio.');
    const dest = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', ...androidPackage.split('.'));
    fs.mkdirSync(dest, { recursive: true });
    for (const file of ['CallBackgroundAudioService.kt', 'CallBackgroundAudioPackage.kt']) {
      fs.copyFileSync(path.join(__dirname, 'call-background-audio', file), path.join(dest, file));
    }
    return mod;
  }]);
};
module.exports.addManifest = addManifest;
module.exports.addPackage = addPackage;
