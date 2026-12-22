# Mobile QA workflow

## Windows Android 10

Run from a clean checkout with Node/pnpm, Android SDK/build-tools, Java, and the project's existing locked dependencies available:

```powershell
pwsh -File scripts/qa/Invoke-AndroidQa.ps1 -ExpectedDevelopCommit <40-character-origin-develop-sha> -Architectures x86_64
```

The script checks `origin/develop` against the supplied SHA, creates a detached short-path worktree, installs from `pnpm-lock.yaml`, generates Android native files, runs React Native codegen and Gradle release packaging, then verifies the APK signature, package/version, min/target SDK, and embedded approved HTTPS API URL. It preserves the worktree and logs under `C:\t\<six-character-commit>` so failures can be inspected without retrying or altering a checkout. It appends a generated app Gradle block with `CMAKE_OBJECT_PATH_MAX=225` so pnpm-generated native code fits Windows path limits; no tracked app source or dependency file changes.

Pass `-Architectures arm64-v8a,x86_64` to request both artifacts. Builds run in order and stop on the first failure; there is no automatic retry or ABI fallback. The generated native templates under `scripts/qa/android-native` address the verified Kotlin package and splash-resource mismatch.

### Ninja regeneration recovery (ARM64 and x86_64)

The ARM64 and x86_64 recoveries diagnosed Expo Modules Core's generated Ninja graphs repeatedly rerunning CMake even though generated source lists and source/dependency timestamps were stable. After locked codegen, the workflow runs the generated configure task for each requested ABI, locates its unique Expo Modules Core `build.ninja` and `CMakeCache.txt` under the new isolated worktree, reads the generated `CMAKE_HOME_DIRECTORY`, and reruns the SDK CMake executable on that exact source/build pair with `-DCMAKE_SUPPRESS_REGENERATION=ON`. It verifies the cache setting and absence of the `RERUN_CMAKE` rule before Gradle packaging. All paths are checked to stay under the fresh staging worktree. This changes generated CMake staging only; it does not edit app source, dependency files, or shared caches. Both final ARM64 and x86_64 QA packages passed signature, manifest, ABI, and approved API checks after this sequence.

Run the 10 artifact-backed workflow checks without rebuilding. Pass the retained APK paths and their independently recorded SHA-256 values; the test has no dependency on an archived build directory:

```powershell
pwsh -File scripts/qa/Test-AndroidQaWorkflow.ps1 `
  -Arm64Apk <private-output-dir>\uokay-android-qa-arm64-v8a.apk `
  -X86Apk <private-output-dir>\uokay-android-qa-x86_64.apk `
  -ExpectedArm64Sha256 <64-character-sha256> `
  -ExpectedX86Sha256 <64-character-sha256>
```

These checks cover path containment, emulator targeting, signature/hash/manifest/ABI/API validation against the selected QA APKs, CMake recovery presence, and secret-free workflow source. They do not build or install an APK. The full build script remains a local QA workflow; run it only with the exact current `origin/develop` SHA.

Install and run the signed-out smoke on an already running `UOkayAndroid10QA` AVD (API 29):

```powershell
pwsh -File scripts/qa/Invoke-AndroidQa.ps1 -ExpectedDevelopCommit <sha> -Architectures x86_64 -InstallAndSmoke -WipeOnlyUOkayAndroid10QA
```

Omit `-WipeOnlyUOkayAndroid10QA` to preserve the emulator data. The script validates the AVD name and API after build verification, refuses multiple emulators or a differently named connected AVD, and never wipes automatically. No sign-in, OTP, or authenticated account flow is automated. The signed-out smoke records Welcome, blank phone, US `+1`, unchecked consents, country-picker navigation, and screenshots. A session-expiry test needs a separately confirmed QA account/backend fixture and remains skipped.

The current build uses the app's existing local debug signing configuration for QA. Do not use this artifact as a production release. No keystore or password is added by this workflow.

## macOS iOS simulator

After these files are reviewed and merged into `develop`, pull the approved commit on the Mac and run from that checkout (no private source copy):

```sh
git fetch origin develop
git switch --detach <approved-develop-sha>
corepack pnpm install --frozen-lockfile
cd apps/mobile
export EXPO_PUBLIC_API_URL=https://vinodbalakumar.com
corepack pnpm exec expo prebuild --platform ios --clean
corepack pnpm exec expo run:ios --device <iOS-simulator-UDID>
```

Use `xcrun simctl list devices available` to choose a simulator and confirm its iOS version; use `xcrun simctl boot <UDID>` only if that simulator is stopped. On the launched app, verify Welcome, open sign-in, confirm phone is blank, default country code is visible, and both consent boxes are unchecked. Capture evidence with `xcrun simctl io <UDID> screenshot <private-output-path>/welcome.png` and the same command for sign-in. Do not enter a phone/OTP or use a personal account. Mark session expiry and authenticated cases skipped unless a safe QA backend and test account are explicitly provided. This is a documented Mac path only; no Mac build or simulator run has been done here.

## Gate

This workflow builds and tests private QA artifacts only. Production deployment, database changes, and account testing require separate authorization. It never pushes, deploys, or invokes paid CI.
