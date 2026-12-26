# Mobile QA workflow

## Windows Android 10

**Required stage lifecycle:** one managed disposable short-path stage and one build at a time; audit existing stage before starting. Prefer compatible prepared stage. If rejected, export and verify artifacts, then safely retire the exact old stage before replacement, never bypass its native-input/RAM guards or accumulate stages. Copy signed APKs, checksum/signature evidence and QA report outside the disposable tree; verify again. Preserve canonical checkout, unmerged changes, active dependencies, databases/volumes, rollback and shared caches; detach junctions safely without traversing targets. Measure C: free-space change. The runner saves verified APKs and signature/release evidence directly in the existing durable artifact directory; post-build independent verification and exact stage retirement are still explicit. Partial runs retain independently verified artifacts and are labelled incomplete.

Run from a clean checkout with Node/pnpm, Android SDK/build-tools, Java, and the project's existing locked dependencies available:

```powershell
pwsh -File scripts/qa/Invoke-AndroidQa.ps1 -ExpectedDevelopCommit <40-character-origin-develop-sha> -Architectures x86_64
```

The script checks `origin/develop` against the supplied SHA, installs from `pnpm-lock.yaml`, generates or safely reuses Android native files, runs React Native codegen and Gradle release packaging, then verifies each selected APK's signature, package/version, min/target SDK, ABI, and embedded approved HTTPS API URL. The single reusable disposable worktree is under `C:\UOKAY\UOK temp; durable output is C:\UOKAY\Artifacts\RetainedAndroidArtifacts\<build-id>`. It appends a generated app Gradle block with `CMAKE_OBJECT_PATH_MAX=225` to mitigate Windows generated-code path limits; native validation is required for the new space-containing path; no tracked app source or dependency file changes.

To reuse the prepared short stage, pass `-PreparedStage 'C:\UOKAY\UOK temp'`. The path must be the canonical reusable `C:\UOKAY\UOK temp` slot; the worktree must have no tracked changes or unexpected untracked files, and no prior Gradle/CMake outputs. The workflow verifies `origin/develop`, checks that mobile, contracts, lockfile, workspace/package configuration, and native template inputs match the exact target commit, then uses a normal detached checkout. It reuses the generated native files only if the resolved Expo config and Android manifest still match the UOkay package, Google sample AdMob app ID, INTERNET permission, and removed AD_ID permission. Any mismatch fails closed without cleaning the stage. Existing durable artifact files remain intact; each run gets a separate build-id folder under the existing retained artifact directory.

Before Gradle codegen and before each ABI, the script samples free RAM every five seconds, waits at most 60 seconds, and requires two consecutive samples individually at or above the configured threshold. A low reading resets the consecutive window; the full sample sequence is logged, and timeout still fails closed. This lets JVM teardown finish without lowering the guard. The default minimum is 4000 MiB (`-MinimumFreeMemoryMiB` can be set to a stricter value but not below 3500 MiB). If memory is too low before ARM64, no Gradle task starts. If ARM64 has passed APK verification but memory is too low before x86_64, the workflow records `STATUS: PAUSED`, stops, and preserves the phone APK and its hash/signature note. Build-only runs may select ARM64 alone; install/smoke or wipe operations require x86_64.

Pass `-Architectures @('arm64-v8a','x86_64')` to request both artifacts in one run. The shared install, prebuild, and codegen run once; ABI-specific CMake configuration and release assembly run sequentially. There is no automatic retry or ABI fallback. Windows uses the pinned pnpm process-only `--config.virtual-store-dir-max-length=40` during install, identifies Expo Modules Core by package metadata, and rejects the observed deep native path if it reaches the legacy 248-character directory limit. No registry changes or additional temporary directories are required. The generated native templates under `scripts/qa/android-native` address the verified Kotlin package and splash-resource mismatch.

Prepared-stage phone-first invocation (run only after free RAM is stably above the guard). Capture the current remote SHA explicitly; the workflow checks that exact SHA against `origin/develop` again before checkout. At the time of this correction, the observed remote was `e7ba20994fe07d1942eba0294fb39ba3487ad0f7`; the prepared stage's app/mobile tree matches source `b4c2d663330e64c8c1e4161a67bdccf58ab5234c` (the remote change since then was docs-only). Re-read the remote SHA for each run rather than copying the historical value:

```powershell
$freeMiB = [math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
if ($freeMiB -lt 4000) { throw "Need at least 4000 MiB free; found $freeMiB MiB." }
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-17'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:COREPACK_ENABLE_NETWORK = '0'
$env:npm_config_offline = 'true'
function pnpm { corepack pnpm @args }
& git -C 'C:\UOKAY\source' fetch origin develop
if ($LASTEXITCODE -ne 0) { throw 'Could not fetch the origin/develop commit object into the prepared stage.' }
$remoteLine = (& git -C 'C:\UOKAY\source' ls-remote origin refs/heads/develop | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $remoteLine -notmatch '^([0-9a-f]{40})\s+refs/heads/develop$') { throw 'Could not resolve exact origin/develop SHA.' }
$expectedDevelop = $Matches[1]

pwsh -File scripts/qa/Invoke-AndroidQa.ps1 `
  -Repository 'C:\UOKAY\source' `
  -PreparedStage 'C:\UOKAY\UOK temp' `
  -ExpectedDevelopCommit $expectedDevelop `
  -ApiUrl 'https://vinodbalakumar.com' `
  -Architectures @('arm64-v8a','x86_64')
```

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

After a successful signed build, copy and rehash required APKs, SHA-256 checksums and QA report into the dedicated retained artifact directory outside the disposable stage. Confirm the exact C:\UOKAY\UOK temp worktree path, unchanged source and no active build process, then safely remove only that disposable slot. Never remove shared caches, repository, database or backups. Leave C:\UOKAY, canonical source and Artifacts in place; do not accumulate another build folder.

Private owner-approved Spin video builds only: the ordinary build explicitly sets EXPO_PUBLIC_SPIN_QA_ADS=false, even if the caller environment is already true. Use `-EnablePrivateSpinVideo -PrivateSpinVideoBackendVerified` only after read-only verification of backend flag, enrolled/consented intended QA accounts and exact owner-approved clip. The script verifies the local approved clip's exact bytes/SHA and same-origin PostgreSQL health before staging, records the selected flag in release notes, and restores the prior process environment after the run. This does not enable server flags, expand eligibility, guarantee playback, or authorize any reward/recording. No clip is copied into the APK.
