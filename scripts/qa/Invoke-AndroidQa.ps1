[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-f]{40}$')][string]$ExpectedDevelopCommit,
  [string]$Repository = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)),
  [string]$ApiUrl = 'https://vinodbalakumar.com',
  [string]$PreparedStage,
  [ValidateRange(3500,65536)][int]$MinimumFreeMemoryMiB = 4000,
  [ValidateSet('arm64-v8a','x86_64')][string[]]$Architectures = @('arm64-v8a','x86_64'),
  [switch]$EnablePrivateSpinVideo,
  [switch]$PrivateSpinVideoBackendVerified,
  [switch]$InstallAndSmoke,
  [switch]$WipeOnlyUOkayAndroid10QA
)

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'QaWorkflowCore.psm1') -Force
if ($ApiUrl -cne 'https://vinodbalakumar.com') { throw 'QA builds are pinned to the approved HTTPS API origin.' }
$Architectures = @(Resolve-QaArchitectures -Requested $Architectures)
if (($InstallAndSmoke -or $WipeOnlyUOkayAndroid10QA) -and $Architectures -notcontains 'x86_64') { throw 'Android emulator install/smoke requires the x86_64 artifact.' }
$Repository = (Resolve-Path -LiteralPath $Repository).Path
$remote = (& git -C $Repository ls-remote origin refs/heads/develop | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $remote -notmatch '^([0-9a-f]{40})\s+refs/heads/develop$') { throw 'Could not read origin/develop.' }
$commit = $Matches[1]
if ($commit -cne $ExpectedDevelopCommit) { throw "origin/develop is $commit, expected $ExpectedDevelopCommit; refusing to build." }
& git -C $Repository cat-file -e "$commit^{commit}"
if ($LASTEXITCODE -ne 0) { throw "Expected commit is not available in the selected repository: $commit" }

# Always override an inherited Expo flag; never implicitly enable private QA video.
# The verification switch is an explicit operator attestation after read-only
# backend/owner-approved QA-account eligibility and clip checks; health alone is insufficient.
$clipVerified = $false
$apiHealthy = $false
if ($EnablePrivateSpinVideo) {
  if (-not $PrivateSpinVideoBackendVerified) { throw 'Verify private QA backend and authorized account eligibility before opting in.' }
  $approvedClip = Join-Path $env:LOCALAPPDATA 'UOkayQA\SpinPrivate\videoplayback.mp4'
  if (Test-Path -LiteralPath $approvedClip -PathType Leaf) {
    $clip = Get-Item -LiteralPath $approvedClip -Force
    $clipVerified = -not ($clip.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
      $clip.Length -eq 10824888 -and
      (Get-FileHash -LiteralPath $approvedClip -Algorithm SHA256).Hash -ceq '1C2E317DCC7C6D4E54495377A8724773DBD74081A4E64DCCCF5DF4A8CD621323'
  }
  if (-not $clipVerified) { throw 'Approved private QA Spin clip missing or hash mismatch.' }
  $health = Invoke-RestMethod -Uri "$ApiUrl/health" -TimeoutSec 10
  $apiHealthy = $health.data.status -eq 'ok' -and $health.data.dependencies.postgres -eq 'ok'
}
$privateSpinVideoFlag = Resolve-QaPrivateSpinVideoFlag -Enabled $EnablePrivateSpinVideo.IsPresent -BackendVerified $PrivateSpinVideoBackendVerified.IsPresent -ClipVerified $clipVerified -ApiHealthy $apiHealthy
$priorSpinVideoFlag = [Environment]::GetEnvironmentVariable('EXPO_PUBLIC_SPIN_QA_ADS','Process')

$buildId = "android-$($commit.Substring(0,12))-$(Get-Date -Format yyyyMMdd-HHmmss)-$PID"
$stageRoot = 'C:\UOKAY'
$canonicalStage = Join-Path $stageRoot 'UOK temp'
if ($Repository -cne (Join-Path $stageRoot 'source')) { throw 'Build repository must be C:\UOKAY\source.' }
$rootItem = Get-Item -LiteralPath $stageRoot -Force
if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'C:\UOKAY must be a real directory.' }
$sourceItem = Get-Item -LiteralPath $Repository -Force
if (-not $sourceItem.PSIsContainer -or ($sourceItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Canonical source must be a real directory.' }
$outRoot = Join-Path $stageRoot 'Artifacts\RetainedAndroidArtifacts'
foreach ($dir in @((Join-Path $stageRoot 'Artifacts'), $outRoot)) {
  $artifactItem = Get-Item -LiteralPath $dir -Force -ErrorAction Stop
  if (-not $artifactItem.PSIsContainer -or ($artifactItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Unsafe retained artifact directory: $dir" }
}
$out = Assert-QaPathWithinRoot -Path (Join-Path $outRoot $buildId) -Root $outRoot
if (Test-Path -LiteralPath $out) { throw "Artifact directory already exists: $out" }
$preparedStageReused = $false
$preparedCommit = $null
if ($PreparedStage) {
  $stage = Assert-QaPreparedStagePath -Path $PreparedStage
  if (-not (Test-Path -LiteralPath $stage -PathType Container)) { throw "Prepared stage does not exist: $stage" }
  $stageItem = Get-Item -LiteralPath $stage -Force
  $stageRootItem = Get-Item -LiteralPath $stageRoot -Force -ErrorAction Stop
  if (($stageItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($stageRootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Prepared stage or C:\UOKAY is a reparse point; refusing reuse.' }
  $stageTop = (& git -C $stage rev-parse --show-toplevel | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($stageTop).TrimEnd('\') -cne $stage) { throw 'Prepared stage is not the canonical root of a Git worktree.' }
  $repositoryOrigin = (& git -C $Repository remote get-url origin | Out-String).Trim()
  $stageOrigin = (& git -C $stage remote get-url origin | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $repositoryOrigin -cne $stageOrigin) { throw 'Prepared stage origin differs from the selected repository.' }
  $sourceCommon = (& git -C $Repository rev-parse --path-format=absolute --git-common-dir | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Could not resolve canonical source Git object store.' }
  $stageCommon = (& git -C $stage rev-parse --path-format=absolute --git-common-dir | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($stageCommon) -cne [IO.Path]::GetFullPath($sourceCommon)) { throw 'Prepared stage is not a worktree of the canonical source repository.' }
  $trackedStatus = @(& git -C $stage status --porcelain=v1 --untracked-files=no)
  if ($LASTEXITCODE -ne 0 -or $trackedStatus.Count -gt 0) { throw 'Prepared stage has tracked changes; refusing checkout or reuse.' }
  $allStatus = @(& git -C $stage status --porcelain=v1 --untracked-files=all)
  $unexpectedStatus = $allStatus
  if ($LASTEXITCODE -ne 0 -or $unexpectedStatus.Count -gt 0) { throw "Prepared stage has unexpected untracked files: $($unexpectedStatus -join '; ')" }
  $preparedCommit = (& git -C $stage rev-parse HEAD | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Could not resolve prepared stage commit.' }
  foreach ($relativeOutput in @('apps\mobile\android\app\build','apps\mobile\android\app\.cxx','apps\mobile\android\.cxx','apps\mobile\android\build')) {
    if (Test-Path -LiteralPath (Join-Path $stage $relativeOutput)) { throw "Prepared stage contains prior Gradle/CMake output ($relativeOutput); refusing to reuse it." }
  }
  $buildInputs = @('.gitignore','package.json','pnpm-workspace.yaml','pnpm-lock.yaml','.npmrc','apps/mobile','packages/contracts','scripts/qa/android-native')
  $inputChanges = @(& git -C $stage diff --name-only $preparedCommit $commit -- $buildInputs)
  if ($LASTEXITCODE -ne 0 -or $inputChanges.Count -gt 0) { throw "Prepared native inputs differ from the exact remote source: $($inputChanges -join ', ')" }
  & git -C $stage checkout --detach $commit
  if ($LASTEXITCODE -ne 0) { throw 'Normal checkout of the exact remote commit failed; prepared files were not cleaned.' }
  $checkedOutCommit = (& git -C $stage rev-parse HEAD | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $checkedOutCommit -cne $commit) { throw 'Prepared stage checkout did not land on the exact remote commit.' }
  $trackedStatus = @(& git -C $stage status --porcelain=v1 --untracked-files=no)
  if ($LASTEXITCODE -ne 0 -or $trackedStatus.Count -gt 0) { throw 'Prepared stage is not tracked-clean after checkout.' }
  $preparedStageReused = $true
} else {
  $stage = $canonicalStage
  $stage = Assert-QaPreparedStagePath -Path $stage
  if (Test-Path -LiteralPath $stage) { throw "Reusable build slot already exists: $stage. Retain signed APKs/checksums/QA report and safely remove disposable stage before rebuilding." }
  & git -C $Repository worktree add --detach $stage $commit
  if ($LASTEXITCODE -ne 0) { throw 'Could not create clean detached worktree.' }
}
New-Item -ItemType Directory -Path $out | Out-Null
$log = Join-Path $out 'build.log'
Start-Transcript -Path $log | Out-Null
try {
  $env:EXPO_PUBLIC_API_URL = $ApiUrl
  $env:EXPO_PUBLIC_SPIN_QA_ADS = $privateSpinVideoFlag
  $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:LOCALAPPDATA + '\Android\Sdk' }
  $bt = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $bt) { throw 'Android build-tools not found.' }
  $signer = Join-Path $bt.FullName 'apksigner.bat'
  $aapt = Join-Path $bt.FullName 'aapt.exe'
  "Build ID: $buildId`nCommit: $commit`nAPI: $ApiUrl`nGenerated: $(Get-Date -Format o)`nAuthenticated/OTP checks: SKIPPED (no approved QA account/backend fixture)`nPrivate QA Spin video build flag: $privateSpinVideoFlag (runtime eligibility still required)`n" | Set-Content -LiteralPath (Join-Path $out 'release-note.txt')
  Push-Location (Join-Path $stage 'apps\mobile')
  try {
    if ($preparedStageReused) { & pnpm install --offline --frozen-lockfile --config.virtual-store-dir-max-length=40 }
    else { & pnpm install --frozen-lockfile --config.virtual-store-dir-max-length=40 }
    if ($LASTEXITCODE -ne 0) { throw 'Locked pnpm install failed.' }
    $corePackage = Find-QaPnpmPackageDirectory -Stage $stage -Package 'expo-modules-core' -Version '58.2.2'
    $coreNativePathLength = Assert-QaCoreNativePathLength -PackageDirectory $corePackage
    Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Projected Expo Modules Core deep native directory: $coreNativePathLength characters (<248)."
    if (-not $preparedStageReused) {
      & pnpm exec expo prebuild --platform android --clean
      if ($LASTEXITCODE -ne 0) { throw 'Clean Expo Android prebuild failed.' }
    }
    $hermesEvidence = Set-QaGeneratedHermesCommand -Stage $stage
    Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Hermes HBC$($hermesEvidence.BytecodeVersion) relative executable verified: $($hermesEvidence.RelativeCompiler); generated Gradle SHA256 before $($hermesEvidence.BeforeSha256), after $($hermesEvidence.AfterSha256)."
    $resolvedConfigJson = & pnpm exec expo config --json | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Could not resolve Expo Android configuration.' }
    try { $resolvedConfig = $resolvedConfigJson | ConvertFrom-Json -ErrorAction Stop } catch { throw 'Resolved Expo configuration was not valid JSON.' }
    # FCM client setup is optional and restricted to the owner's approved QA
    # project. Prepared stages must not silently retain or omit its native file.
    $generatedFcm = 'android\app\google-services.json'
    $expectedFcm = [string]$resolvedConfig.android.googleServicesFile
    if ($expectedFcm) {
      if (-not (Test-Path -LiteralPath $generatedFcm -PathType Leaf)) { throw 'QA Firebase native config missing; regenerate the Android stage with the approved QA client configuration.' }
      $expectedFcmHash = (Get-FileHash -LiteralPath $expectedFcm -Algorithm SHA256).Hash
      $generatedFcmHash = (Get-FileHash -LiteralPath $generatedFcm -Algorithm SHA256).Hash
      if ($expectedFcmHash -cne $generatedFcmHash) { throw 'QA Firebase native config does not match resolved Expo config; regenerate the Android stage.' }
      Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "FCM client configuration: approved QA project (SHA-256 $generatedFcmHash); live delivery not verified."
    } elseif (Test-Path -LiteralPath $generatedFcm -PathType Leaf) {
      throw 'Prepared stage contains Firebase client settings but QA FCM was not enabled; regenerate the Android stage.'
    }
    $admobPackagePath = Join-Path (Get-Location).Path 'node_modules\react-native-google-mobile-ads\package.json'
    if (-not (Test-Path -LiteralPath $admobPackagePath)) { throw 'Locked Google Mobile Ads package is missing after installation.' }
    $admobPackage = Get-Content -LiteralPath $admobPackagePath -Raw | ConvertFrom-Json
    if ($admobPackage.version -cne '17.6.1') { throw "Unexpected Google Mobile Ads package version: $($admobPackage.version)" }
    $admobPlugins = @($resolvedConfig.plugins | Where-Object { $_ -is [array] -and $_.Count -ge 2 -and $_[0] -eq 'react-native-google-mobile-ads' })
    if ($admobPlugins.Count -ne 1) { throw 'Expected one Google Mobile Ads config plugin.' }
    $admobAppId = [string]$admobPlugins[0][1].androidAppId
    # Keep these source templates versioned with the workflow: Expo's generated
    # package path and splash attributes drifted from the pinned native modules.
    $nativeTemplate = Join-Path $PSScriptRoot 'android-native'
    $nativeApp = 'android\app\src\main'
    New-Item -ItemType Directory -Force -Path "$nativeApp\java\com\uokay\app", "$nativeApp\res\values" | Out-Null
    $mainApplicationPath = "$nativeApp\java\com\uokay\app\MainApplication.kt"
    if (-not (Test-Path -LiteralPath $mainApplicationPath -PathType Leaf)) {
      throw 'Generated MainApplication is missing; cannot verify native plugin registrations.'
    }
    $generatedMainApplication = Get-Content -LiteralPath $mainApplicationPath -Raw
    $templateMainApplication = Get-Content -LiteralPath "$nativeTemplate\java\com\uokay\app\MainApplication.kt" -Raw
    $generatedClasses = @{
      CallBackgroundAudioPackage = Test-Path -LiteralPath "$nativeApp\java\com\uokay\app\CallBackgroundAudioPackage.kt" -PathType Leaf
      UOkayFacePresencePackage = Test-Path -LiteralPath "$nativeApp\java\io\livekit\reactnative\webrtc\UOkayFacePresencePackage.java" -PathType Leaf
      WaitingOverlayPackage = Test-Path -LiteralPath "$nativeApp\java\com\uokay\app\WaitingOverlayPackage.kt" -PathType Leaf
    }
    $mergedMainApplication = Merge-QaMainApplicationRegistrations -Template $templateMainApplication -Generated $generatedMainApplication -GeneratedClassExists $generatedClasses
    Copy-Item "$nativeTemplate\java\com\uokay\app\MainActivity.kt" "$nativeApp\java\com\uokay\app" -Force
    [IO.File]::WriteAllText((Resolve-Path -LiteralPath $mainApplicationPath).Path, $mergedMainApplication)
    Copy-Item "$nativeTemplate\res\values\colors.xml", "$nativeTemplate\res\values\strings.xml", "$nativeTemplate\res\values\styles.xml" "$nativeApp\res\values" -Force
    if (-not (Test-Path 'android\app\src\main\java\com\uokay\app\MainActivity.kt')) { throw 'Generated MainActivity is missing at the app namespace path.' }
    $styles = Get-Content 'android\app\src\main\res\values\styles.xml' -Raw
    if ($styles -notmatch 'windowSplashScreenAnimatedIcon' -or $styles -notmatch 'postSplashScreenTheme') { throw 'Generated splash theme is missing its Android 12 icon or post-splash theme; stopping before Gradle packaging.' }
    $manifestText = Get-Content 'android\app\src\main\AndroidManifest.xml' -Raw
    $generatedAppGradle = Assert-QaPathWithinRoot -Path (Join-Path $stage 'apps\mobile\android\app\build.gradle') -Root $stage
    $generatedAppGradleText = Get-Content -LiteralPath $generatedAppGradle -Raw
    Assert-QaGeneratedAndroidConfig -ManifestText $manifestText -GradleText $generatedAppGradleText -Package $resolvedConfig.android.package -AdMobAppId $admobAppId -BlockedPermissions @($resolvedConfig.android.blockedPermissions) | Out-Null
    if ($preparedStageReused) {
      Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Prepared stage reused: $stage`nPrepared source commit: $preparedCommit`nExact checked-out commit: $commit`nNative prebuild reused after mobile/contracts/lock/config tree and manifest checks passed.`n"
    } else {
      Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Native prebuild: generated fresh from exact source commit $commit.`n"
    }
    $generatedAppGradle = Assert-QaPathWithinRoot -Path (Join-Path $stage 'apps\mobile\android\app\build.gradle') -Root $stage
    $generatedAppGradleText = Get-Content -LiteralPath $generatedAppGradle -Raw
    $objectPathArgumentCount = [regex]::Matches($generatedAppGradleText, [regex]::Escape("arguments '-DCMAKE_OBJECT_PATH_MAX=225'")).Count
    if ($objectPathArgumentCount -gt 1) { throw 'Generated Gradle config has duplicate CMAKE_OBJECT_PATH_MAX arguments.' }
    if ($objectPathArgumentCount -eq 0) {
      @'

android {
  defaultConfig {
    externalNativeBuild {
      cmake {
        arguments '-DCMAKE_OBJECT_PATH_MAX=225'
      }
    }
  }
}
'@ | Add-Content -LiteralPath $generatedAppGradle -Encoding ascii
    }
    Push-Location android
    try {
      $codegenMemory = Get-QaStableMemorySamples -MinimumFreeMemoryMiB $MinimumFreeMemoryMiB
      if (-not $codegenMemory.Stable) { throw "Stable memory guard failed before Gradle codegen; need $MinimumFreeMemoryMiB MiB, samples: $($codegenMemory.SamplesMiB -join ', ')." }
      Write-Host "Stable memory guard passed before Gradle codegen; samples: $($codegenMemory.SamplesMiB -join ', ') MiB."
      & .\gradlew.bat --no-daemon generateCodegenArtifactsFromSchema
      if ($LASTEXITCODE -ne 0) { throw 'React Native codegen failed.' }
      $completedArchitectures = [Collections.Generic.List[string]]::new()
      $pausedArchitecture = $null
      foreach ($architecture in $Architectures) {
        $abiMemory = Get-QaStableMemorySamples -MinimumFreeMemoryMiB $MinimumFreeMemoryMiB
        if (-not $abiMemory.Stable) {
          if ($architecture -eq 'x86_64' -and $completedArchitectures.Contains('arm64-v8a')) {
            $pausedArchitecture = $architecture
            Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "STATUS: PAUSED before $architecture; stable free memory was below $MinimumFreeMemoryMiB MiB (samples: $($abiMemory.SamplesMiB -join ', ') MiB). Verified ARM64 APK is preserved in this output folder.`n"
            Write-Warning "Paused $architecture build for low memory. Verified ARM64 output remains at $out."
            break
          }
          throw "Stable memory guard failed before $architecture; need $MinimumFreeMemoryMiB MiB, samples: $($abiMemory.SamplesMiB -join ', ')."
        }
        Write-Host "Stable memory guard passed before $architecture; samples: $($abiMemory.SamplesMiB -join ', ') MiB."
        if ($architecture -in @('arm64-v8a','x86_64')) {
          # Expo Modules Core's generated Ninja graph can keep rerunning CMake
          # on Windows even when generated source lists and inputs are stable.
          # Configure only the fresh staging graph, then suppress its automatic
          # regeneration rule before the normal Gradle packaging task.
          $configureTask = ":expo-modules-core:configureCMakeRelWithDebInfo[$architecture]"
          & .\gradlew.bat --no-daemon $configureTask "-PreactNativeArchitectures=$architecture"
          if ($LASTEXITCODE -ne 0) { throw "Expo Modules Core CMake configure failed for $architecture." }
          $cmakeRoots = @((Join-Path $stage 'apps\mobile\android'))
          $cmakeRoots += Join-Path $corePackage 'android'
          $ninjaFiles = @()
          foreach ($root in $cmakeRoots) {
            $safeRoot = Assert-QaPathWithinRoot -Path $root -Root $stage
            if (Test-Path -LiteralPath $safeRoot) { $ninjaFiles += Get-ChildItem -LiteralPath $safeRoot -Filter build.ninja -File -Recurse -ErrorAction SilentlyContinue }
          }
          $candidates = @()
          foreach ($ninjaFile in $ninjaFiles) {
            $buildDir = Assert-QaPathWithinRoot -Path $ninjaFile.DirectoryName -Root $stage
            $cache = Join-Path $buildDir 'CMakeCache.txt'
            if (-not (Test-Path -LiteralPath $cache)) { continue }
            $cacheText = Get-Content -LiteralPath $cache -Raw
            if ($cacheText -notmatch "ANDROID_ABI:UNINITIALIZED=$([regex]::Escape($architecture))" -and $cacheText -notmatch "ANDROID_ABI:STRING=$([regex]::Escape($architecture))") { continue }
            $homeMatch = [regex]::Match($cacheText, '(?m)^CMAKE_HOME_DIRECTORY:INTERNAL=(.+)$')
            if (-not $homeMatch.Success) { throw "Generated CMake cache has no source directory: $cache" }
            $sourceDir = Assert-QaPathWithinRoot -Path $homeMatch.Groups[1].Value -Root $stage
            $candidates += [pscustomobject]@{ Build = $buildDir; Source = $sourceDir; Ninja = $ninjaFile.FullName }
          }
          $coreCandidates = @($candidates | Where-Object { $_.Source -match 'expo-modules-core' })
          if ($coreCandidates.Count -ne 1) { throw "Expected one fresh Expo Modules Core Ninja graph for $architecture; found $($coreCandidates.Count)." }
          $cmakeExe = Get-ChildItem -LiteralPath (Join-Path $sdk 'cmake') -Filter cmake.exe -File -Recurse | Sort-Object FullName -Descending | Select-Object -First 1
          if (-not $cmakeExe) { throw 'Android SDK CMake executable not found.' }
          & $cmakeExe.FullName -S $coreCandidates[0].Source -B $coreCandidates[0].Build -DCMAKE_SUPPRESS_REGENERATION=ON
          if ($LASTEXITCODE -ne 0) { throw 'Fresh Expo Modules Core CMake suppression configure failed.' }
          $cacheText = Get-Content -LiteralPath (Join-Path $coreCandidates[0].Build 'CMakeCache.txt') -Raw
          $manifestText = Get-Content -LiteralPath $coreCandidates[0].Ninja -Raw
          if ($cacheText -notmatch 'CMAKE_SUPPRESS_REGENERATION:(BOOL|UNINITIALIZED)=ON' -or $manifestText -match '(?m)^build build\.ninja: RERUN_CMAKE') { throw 'CMake regeneration suppression did not update the generated Ninja graph.' }
          Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "CMake recovery: fresh generated Expo Modules Core graph under stage; CMAKE_SUPPRESS_REGENERATION=ON; verified no RERUN_CMAKE rule. No source or dependency changes."
        }
        & .\gradlew.bat --no-daemon assembleRelease "-PreactNativeArchitectures=$architecture"
        if ($LASTEXITCODE -ne 0) { throw "Gradle release packaging failed for $architecture." }
        $builtApk = Join-Path $stage 'apps\mobile\android\app\build\outputs\apk\release\app-release.apk'
        if (-not (Test-Path -LiteralPath $builtApk)) { throw "Gradle produced no APK for $architecture." }
        $outputApk = Join-Path $out "uokay-android-qa-$architecture.apk"
        Copy-Item -LiteralPath $builtApk -Destination $outputApk -Force
        $report = Get-QaApkReport -Apk $outputApk -Signer $signer -Aapt $aapt -Architecture $architecture -ApiUrl $ApiUrl
        $signatureOutput = & $signer verify --verbose --print-certs $outputApk | Out-String
        if ($LASTEXITCODE -ne 0) { throw "Signature recording failed for $architecture." }
        $signatureOutput | Set-Content -LiteralPath (Join-Path $out "signature-$architecture.txt")
        Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Architecture: $architecture`nAPK: $outputApk`nSHA-256: $($report.SHA256)`nBytes: $($report.Bytes)`nSigner certificate SHA-256: $($report.CertificateSha256)`n"
        $completedArchitectures.Add($architecture)
      }
      if ($pausedArchitecture) { throw "Build paused before $pausedArchitecture. Verified artifacts are preserved at $out." }
    } finally { Pop-Location }
  } finally { Pop-Location }

  $apk = Join-Path $out 'uokay-android-qa-x86_64.apk'
  if (($InstallAndSmoke -or $WipeOnlyUOkayAndroid10QA) -and -not (Test-Path -LiteralPath $apk)) { throw "Emulator install/smoke requires a verified x86_64 QA APK: $apk" }
  if ($WipeOnlyUOkayAndroid10QA -or $InstallAndSmoke) {
    $adb = Join-Path $sdk 'platform-tools\adb.exe'
    $emu = Join-Path $sdk 'emulator\emulator.exe'
    $avds = (& $emu -list-avds | Out-String).Trim().Split("`n") | ForEach-Object { $_.Trim() }
    if ($avds -notcontains 'UOkayAndroid10QA') { throw 'Named QA AVD not found.' }
    $deviceLines = @(& $adb devices | Select-Object -Skip 1)
    $serial = Assert-QaDeviceScope -DeviceLines $deviceLines -ResolveAvdName { param($id) (& $adb -s $id emu avd name 2>$null | Select-Object -First 1).Trim() }
    $devices = @($deviceLines | Where-Object { $_ -match '^emulator-\d+\s+device$' })
    if ($WipeOnlyUOkayAndroid10QA) {
      if ($devices.Count -eq 1) {
        & $adb -s $serial emu kill
        if ($LASTEXITCODE -ne 0) { throw 'Could not stop the exact QA AVD for its requested wipe.' }
      }
      Start-Process -FilePath $emu -ArgumentList @('-avd','UOkayAndroid10QA','-wipe-data','-no-snapshot-load') -WindowStyle Hidden
      $deadline = (Get-Date).AddMinutes(5)
      $serial = $null
      do {
        Start-Sleep -Seconds 5
        $connected = @(& $adb devices | Select-String '^emulator-\d+\s+device')
        if ($connected.Count -eq 1) { $serial = ($connected[0].ToString() -split '\s+')[0] }
        elseif ($connected.Count -gt 1) { throw 'More than one emulator appeared during the QA boot.' }
      } until ($serial -or (Get-Date) -gt $deadline)
      if (-not $serial) { throw 'Wiped QA AVD did not boot.' }
    } elseif ($devices.Count -ne 1) { throw 'No running QA AVD; use the explicit wipe switch to start the named clean AVD.' }
    $api = (& $adb -s $serial shell getprop ro.build.version.sdk).Trim()
    if ($api -ne '29') { throw "Target AVD API is $api, expected 29." }
    & $adb -s $serial install -r $apk
    if ($LASTEXITCODE -ne 0) { throw 'APK install failed.' }
    & $adb -s $serial shell monkey -p com.uokay.app 1 | Out-Null
    Start-Sleep -Seconds 8
    $ui = Join-Path $out 'ui.xml'
    & $adb -s $serial shell uiautomator dump /sdcard/window.xml | Out-Null
    & $adb -s $serial pull /sdcard/window.xml $ui | Out-Null
    $xml = Get-Content -LiteralPath $ui -Raw
    if ($xml -notmatch 'Let.?s Go') { throw 'Welcome screen was not observed.' }
    & $adb -s $serial shell screencap -p /sdcard/qa-welcome.png
    & $adb -s $serial pull /sdcard/qa-welcome.png (Join-Path $out 'welcome.png') | Out-Null
    $node = [regex]::Match($xml, '<node[^>]*text="Let.?s Go"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"')
    if (-not $node.Success) { throw 'Could not locate accessible Welcome button.' }
    $x = [int](([int]$node.Groups[1].Value + [int]$node.Groups[3].Value) / 2)
    $y = [int](([int]$node.Groups[2].Value + [int]$node.Groups[4].Value) / 2)
    & $adb -s $serial shell input tap $x $y
    Start-Sleep -Seconds 2
    & $adb -s $serial shell uiautomator dump /sdcard/window.xml | Out-Null
    & $adb -s $serial pull /sdcard/window.xml $ui | Out-Null
    $xml = Get-Content -LiteralPath $ui -Raw
    [xml]$uiDoc = $xml
    $uiNodes = @($uiDoc.SelectNodes('//node'))
    if (-not ($uiNodes | Where-Object { $_.GetAttribute('content-desc') -eq 'Country code, US, +1' }) -or -not ($uiNodes | Where-Object { $_.GetAttribute('text') -eq 'Mobile number' })) { throw 'Fresh blank sign-in/default country assertion failed.' }
    $checks = @($uiNodes | Where-Object { $_.GetAttribute('checkable') -eq 'true' })
    if ($checks.Count -ne 2 -or ($checks | Where-Object { $_.GetAttribute('checked') -ne 'false' }).Count -gt 0) { throw 'Fresh consent controls were not both unchecked.' }
    & $adb -s $serial shell screencap -p /sdcard/qa-signin.png
    & $adb -s $serial pull /sdcard/qa-signin.png (Join-Path $out 'signin.png') | Out-Null
    $country = $uiNodes | Where-Object { $_.GetAttribute('content-desc') -eq 'Country code, US, +1' } | Select-Object -First 1
    $bounds = [regex]::Match($country.GetAttribute('bounds'), '\[(\d+),(\d+)\]\[(\d+),(\d+)\]')
    if (-not $bounds.Success) { throw 'Country selector bounds missing.' }
    $cx = [int](([int]$bounds.Groups[1].Value + [int]$bounds.Groups[3].Value) / 2)
    $cy = [int](([int]$bounds.Groups[2].Value + [int]$bounds.Groups[4].Value) / 2)
    & $adb -s $serial shell input tap $cx $cy
    Start-Sleep -Seconds 2
    & $adb -s $serial shell uiautomator dump /sdcard/window.xml | Out-Null
    & $adb -s $serial pull /sdcard/window.xml $ui | Out-Null
    $xml = Get-Content -LiteralPath $ui -Raw
    if ($xml -notmatch 'Choose your country' -or $xml -notmatch 'Search country or code') { throw 'Country picker did not open.' }
    & $adb -s $serial shell screencap -p /sdcard/qa-country.png
    & $adb -s $serial pull /sdcard/qa-country.png (Join-Path $out 'country.png') | Out-Null
    & $adb -s $serial shell input keyevent 4
    Start-Sleep -Seconds 1
    & $adb -s $serial shell uiautomator dump /sdcard/window.xml | Out-Null
    & $adb -s $serial pull /sdcard/window.xml $ui | Out-Null
    $xml = Get-Content -LiteralPath $ui -Raw
    if ($xml -notmatch 'Country code, US, \+1' -or $xml -notmatch 'Mobile number') { throw 'Sign-in did not return intact from country picker.' }
    Add-Content -LiteralPath (Join-Path $out 'release-note.txt') -Value "Device: UOkayAndroid10QA / Android API 29`nObserved: Welcome; blank phone; US +1; consents unchecked; no OTP entered; screenshot files in this folder. Session-expiry/live authenticated scenario: SKIPPED."
  }
  Write-Output (Get-Content -LiteralPath (Join-Path $out 'release-note.txt') -Raw)
} finally {
  [Environment]::SetEnvironmentVariable('EXPO_PUBLIC_SPIN_QA_ADS',$priorSpinVideoFlag,'Process')
  Stop-Transcript | Out-Null
}
