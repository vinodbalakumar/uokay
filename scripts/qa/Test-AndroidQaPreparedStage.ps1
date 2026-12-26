[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$qaRoot = $PSScriptRoot
Import-Module (Join-Path $qaRoot 'QaWorkflowCore.psm1') -Force
$checks = [Collections.Generic.List[string]]::new()

$validStage = Assert-QaPreparedStagePath -Path 'C:\UOKAY\UOK temp'
if ($validStage -cne 'C:\UOKAY\UOK temp') { throw 'Canonical prepared stage path changed.' }
$checks.Add('canonical short prepared stage path is accepted')
foreach ($badPath in @('C:\Users\HP\projects\uokay', 'C:\UOKAY\UOK temp\nested', 'C:\t\952406', 'C:\UOKAY\source', 'C:\Build\qa', 'C:\UOKAY\Artifacts', 'C:\UOKAY\..\UOK temp')) {
  $rejected = $false
  try { Assert-QaPreparedStagePath -Path $badPath | Out-Null } catch { $rejected = $true }
  if (-not $rejected) { throw "Unsafe prepared stage path was accepted: $badPath" }
}
$checks.Add('outside, nested, and traversal prepared paths are rejected')

if (-not (Test-QaMemorySamples -SamplesMiB @(4100,4050) -MinimumFreeMemoryMiB 4000)) { throw 'Stable memory samples were rejected.' }
if (Test-QaMemorySamples -SamplesMiB @(4200,3999) -MinimumFreeMemoryMiB 4000) { throw 'A below-guard memory sample was accepted.' }
if (Test-QaMemorySamples -SamplesMiB @(4200) -MinimumFreeMemoryMiB 4000) { throw 'A single memory sample was treated as stable.' }
$checks.Add('stable memory guard requires two readings at or above threshold')

# The memory preflight is the same exported implementation used by the real
# workflow. Test controlled samples and waits without invoking CIM/Gradle or
# altering the active native-build process, stage or device.
function Invoke-StubMemoryPreflight {
  param([int[]]$Readings, [int]$MinimumFreeMemoryMiB = 4000)
  $queue = [Collections.Generic.Queue[int]]::new()
  foreach ($value in $Readings) { $queue.Enqueue($value) }
  $waits = [Collections.Generic.List[int]]::new()
  $read = { if ($queue.Count -eq 0) { throw 'Unexpected additional memory sample.' }; $queue.Dequeue() }.GetNewClosure()
  $wait = { param([int]$Seconds) $waits.Add($Seconds) }.GetNewClosure()
  $result = Get-QaStableMemorySamples -MinimumFreeMemoryMiB $MinimumFreeMemoryMiB -ReadMemoryMiB $read -WaitSeconds $wait
  [pscustomobject]@{ Result = $result; Waits = $waits.ToArray(); Remaining = $queue.Count }
}

$healthy = Invoke-StubMemoryPreflight -Readings @(4100,4200,2800)
if (-not $healthy.Result.Stable -or $healthy.Result.SamplesMiB.Count -ne 2 -or $healthy.Waits.Count -ne 1 -or $healthy.Remaining -ne 1) { throw 'Healthy preflight did not stop after two qualifying samples.' }
$recover = Invoke-StubMemoryPreflight -Readings @(2791,5236,5100,1000)
if (-not $recover.Result.Stable -or ($recover.Result.SamplesMiB -join ',') -cne '2791,5236,5100' -or $recover.Waits.Count -ne 2 -or @($recover.Waits | Where-Object { $_ -ne 5 }).Count -ne 0) { throw 'JVM teardown recovery did not require two consecutive qualifying samples five seconds apart.' }
$dip = Invoke-StubMemoryPreflight -Readings @(5000,3999,4500,4000)
if (-not $dip.Result.Stable -or $dip.Result.SamplesMiB.Count -ne 4 -or $dip.Waits.Count -ne 3) { throw 'A low sample failed to reset the consecutive window.' }
$checks.Add('bounded preflight releases immediately after two stable samples, including teardown recovery and a reset after a low sample')

$low = Invoke-StubMemoryPreflight -Readings (@(3999) * 13)
if ($low.Result.Stable -or $low.Result.SamplesMiB.Count -ne 13 -or $low.Waits.Count -ne 12 -or ($low.Waits | Measure-Object -Sum).Sum -ne 60) { throw 'Persistent-low preflight exceeded the maximum wait or incorrectly passed.' }
$lateHigh = Invoke-StubMemoryPreflight -Readings (@(3500) * 12 + @(5000))
if ($lateHigh.Result.Stable -or $lateHigh.Result.SamplesMiB.Count -ne 13) { throw 'Single late high sample was accepted at timeout.' }
$strict = Invoke-StubMemoryPreflight -Readings @(5000,5100,5500,5600) -MinimumFreeMemoryMiB 5500
if (-not $strict.Result.Stable -or $strict.Result.SamplesMiB.Count -ne 4) { throw 'Configured stricter threshold was not preserved.' }
$checks.Add('persistent low and single late high fail closed within 60 seconds, preserving stricter threshold')

$invalidRejected = $false
try { Get-QaStableMemorySamples -ReadMemoryMiB { $null } -WaitSeconds { throw 'Invalid sample should fail immediately' } | Out-Null } catch { $invalidRejected = $_.Exception.Message -match 'valid free-MiB sample' }
if (-not $invalidRejected) { throw 'Invalid memory reading did not fail closed.' }
$checks.Add('invalid free-memory reading fails closed before waiting')


$armOnly = @(Resolve-QaArchitectures -Requested @('arm64-v8a'))
if ($armOnly.Count -ne 1 -or $armOnly[0] -cne 'arm64-v8a') { throw 'ARM64-only selection was not preserved.' }
$both = @(Resolve-QaArchitectures -Requested @('x86_64','arm64-v8a'))
if ($both.Count -ne 2 -or $both[0] -cne 'arm64-v8a' -or $both[1] -cne 'x86_64') { throw 'Combined ABI selection was not normalized phone-first.' }
$emptyRejected = $false
try { Resolve-QaArchitectures -Requested @('armeabi-v7a') | Out-Null } catch { $emptyRejected = $true }
if (-not $emptyRejected) { throw 'Unsupported ABI selection was accepted.' }
$checks.Add('ARM64-only and combined ABI selections are normalized; unsupported selections fail')

$manifest = @'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.INTERNET"/>
  <uses-permission android:name="com.google.android.gms.permission.AD_ID" tools:node="remove"/>
  <application>
    <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="ca-app-pub-3940256099942544~3347511713" tools:replace="android:value"/>
  </application>
</manifest>
'@
$gradle = "defaultConfig { applicationId 'com.uokay.app' }"
if (-not (Assert-QaGeneratedAndroidConfig -ManifestText $manifest -GradleText $gradle -Package 'com.uokay.app' -AdMobAppId 'ca-app-pub-3940256099942544~3347511713' -BlockedPermissions @('com.google.android.gms.permission.AD_ID'))) { throw 'Valid synthetic Android config was rejected.' }
$checks.Add('matching package, sample AdMob ID, INTERNET, and blocked AD_ID config is accepted')
$badConfigRejected = $false
try { Assert-QaGeneratedAndroidConfig -ManifestText $manifest -GradleText $gradle -Package 'com.uokay.app' -AdMobAppId 'ca-app-pub-3940256099942544~3347511713' -BlockedPermissions @() | Out-Null } catch { $badConfigRejected = $true }
if (-not $badConfigRejected) { throw 'Config without blocked AD_ID was accepted.' }
$unblockedManifest = $manifest.Replace(' tools:node="remove"', '')
$badConfigRejected = $false
try { Assert-QaGeneratedAndroidConfig -ManifestText $unblockedManifest -GradleText $gradle -Package 'com.uokay.app' -AdMobAppId 'ca-app-pub-3940256099942544~3347511713' -BlockedPermissions @('com.google.android.gms.permission.AD_ID') | Out-Null } catch { $badConfigRejected = $true }
if (-not $badConfigRejected) { throw 'Manifest with an unremoved AD_ID permission was accepted.' }
$badConfigRejected = $false
try { Assert-QaGeneratedAndroidConfig -ManifestText $manifest -GradleText $gradle -Package 'com.uokay.app' -AdMobAppId 'ca-app-pub-0000000000000000~0000000000' -BlockedPermissions @('com.google.android.gms.permission.AD_ID') | Out-Null } catch { $badConfigRejected = $true }
if (-not $badConfigRejected) { throw 'Non-sample AdMob app ID was accepted.' }
$checks.Add('unblocked AD_ID and non-sample AdMob IDs are rejected')

$workflowPath = Join-Path $qaRoot 'Invoke-AndroidQa.ps1'
$workflow = Get-Content -LiteralPath $workflowPath -Raw
foreach ($required in @('PreparedStage','Assert-QaPreparedStagePath','checkout --detach','diff --name-only','packages/contracts','pnpm-lock.yaml','17.6.1','prior Gradle/CMake output','Artifacts\RetainedAndroidArtifacts','pnpm install --offline --frozen-lockfile','Get-QaStableMemorySamples','MinimumFreeMemoryMiB','STATUS: PAUSED','WipeOnlyUOkayAndroid10QA')) {
  if (-not $workflow.Contains($required)) { throw "Workflow is missing required prepared-stage behavior: $required" }
}
if (@([regex]::Matches($workflow, 'Get-QaStableMemorySamples -MinimumFreeMemoryMiB \$MinimumFreeMemoryMiB')).Count -ne 2 -or $workflow -notmatch 'if \(-not \$codegenMemory\.Stable\)' -or $workflow -notmatch 'if \(-not \$abiMemory\.Stable\)') { throw 'Stable wait is not fail-closed before both codegen and each ABI.' }
if ($workflow -match 'Expected x86_64 QA APK is missing') { throw 'Build-only flow still unconditionally requires x86_64.' }
if ($workflow -notmatch '\$InstallAndSmoke.*x86_64') { throw 'Emulator smoke is not gated on x86_64 selection.' }
if ($workflow -notmatch 'ls-remote origin refs/heads/develop' -or $workflow -match '(?im)git\s+clean\s+-') { throw 'Remote commit validation is missing or worktree cleanup was introduced.' }
if ((Assert-QaPathWithinRoot -Path 'C:\UOKAY\UOK temp\apps\mobile' -Root 'C:\UOKAY\UOK temp') -cne 'C:\UOKAY\UOK temp\apps\mobile') { throw 'Space-containing stage path did not round-trip.' }
if ((Assert-QaPathWithinRoot -Path 'C:\UOKAY\Artifacts\RetainedAndroidArtifacts\android-test' -Root 'C:\UOKAY\Artifacts\RetainedAndroidArtifacts') -cne 'C:\UOKAY\Artifacts\RetainedAndroidArtifacts\android-test') { throw 'Durable output path did not round-trip.' }
if ($workflow.Contains('C:\Build') -or $workflow.Contains('qa-output') -or -not $workflow.Contains('Artifacts\RetainedAndroidArtifacts') -or -not $workflow.Contains('Unsafe retained artifact directory') -or -not $workflow.Contains('Prepared stage is not a worktree of the canonical source repository')) { throw 'Canonical source, single stage, or durable artifact guard missing.' }
$oldPackage = 'C:\UOKAY\UOK temp\node_modules\.pnpm\expo-modules-core@58.2.2_re_94adcceb287b62509f89349f0e3486d4\node_modules\expo-modules-core'
$shortPackage = 'C:\UOKAY\UOK temp\node_modules\.pnpm\expo-mo_94adcceb287b62509f89349f0e3486d4\node_modules\expo-modules-core'
$tooLong = $false
try { Assert-QaCoreNativePathLength -PackageDirectory $oldPackage | Out-Null } catch { $tooLong = $_.Exception.Message -match '263 characters' }
if (-not $tooLong -or (Assert-QaCoreNativePathLength -PackageDirectory $shortPackage) -ne 243) { throw 'Native path guard failed old 263 vs shortened 243 check.' }
if (-not $workflow.Contains("Find-QaPnpmPackageDirectory -Stage " ) -or $workflow.Contains("expo-modules-core@*") -or -not $workflow.Contains('Assert-QaCoreNativePathLength -PackageDirectory')) { throw 'Physical virtual-store metadata lookup or early native path guard is missing.' }
$generatedHermes = @"
react {
    hermesCommand = new File(["node", "--print", "require.resolve('hermes-compiler/package.json', { paths: [require.resolve('react-native/package.json')] })"].execute(null, rootDir).text.trim()).getParentFile().getAbsolutePath() + "/hermesc/%OS-BIN%/hermesc"
}
"@
$relativeHermes = '../../node_modules/.pnpm/hermes-compiler@260318099.0.5/node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe'
$updatedHermes = Set-QaGeneratedHermesCommandText -GradleText $generatedHermes -RelativeCompiler $relativeHermes
if (-not $updatedHermes.Contains("hermesCommand = '$relativeHermes'") -or (Set-QaGeneratedHermesCommandText -GradleText $updatedHermes -RelativeCompiler $relativeHermes) -cne $updatedHermes) { throw 'Hermes relative replacement failed or was not idempotent.' }
foreach ($bad in @('C:/UOKAY/UOK temp/hermesc.exe','../../node_modules/.pnpm/a&b/node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe')) {
  $rejected = $false; try { Set-QaGeneratedHermesCommandText -GradleText $generatedHermes -RelativeCompiler $bad | Out-Null } catch { $rejected = $true }
  if (-not $rejected) { throw 'Unsafe Hermes command accepted.' }
}
foreach ($badText in @('react {}', ($generatedHermes + "`n" + $generatedHermes), "react {`n hermesCommand = 'unexpected.exe'`n}")) {
  $rejected = $false; try { Set-QaGeneratedHermesCommandText -GradleText $badText -RelativeCompiler $relativeHermes | Out-Null } catch { $rejected = $true }
  if (-not $rejected) { throw 'Missing, duplicate, or unexpected Hermes assignment accepted.' }
}
if (-not $workflow.Contains('Set-QaGeneratedHermesCommand -Stage $stage')) { throw 'Runner Hermes generated config helper missing.' }
$checks.Add('Hermes generated override is bounded, idempotent, and rejects unsafe paths or unexpected commands')
$checks.Add('hashed pnpm package paths use metadata lookup and legacy directory length guard before native compilation')
$checks.Add('space-containing build paths and separate durable artifacts are guarded; old stage is forbidden')
$checks.Add('workflow has prepared-stage, per-ABI memory, pause, and selected-ABI guards')

if ((Resolve-QaPrivateSpinVideoFlag -Enabled $false -BackendVerified $true -ClipVerified $true -ApiHealthy $true) -cne 'false') { throw 'Private QA build default must remain OFF.' }
if ((Resolve-QaPrivateSpinVideoFlag -Enabled $true -BackendVerified $true -ClipVerified $true -ApiHealthy $true) -cne 'true') { throw 'Explicit verified private QA opt-in failed.' }
foreach ($missing in @(@($false,$true,$true),@($true,$false,$true),@($true,$true,$false))) {
  $rejected = $false
  try { Resolve-QaPrivateSpinVideoFlag -Enabled $true -BackendVerified $missing[0] -ClipVerified $missing[1] -ApiHealthy $missing[2] | Out-Null } catch { $rejected = $true }
  if (-not $rejected) { throw 'Unverified private QA enable was accepted.' }
}
if (-not $workflow.Contains('$env:EXPO_PUBLIC_SPIN_QA_ADS = $privateSpinVideoFlag') -or -not $workflow.Contains('Private QA Spin video build flag:') -or -not $workflow.Contains("SetEnvironmentVariable('EXPO_PUBLIC_SPIN_QA_ADS',")) { throw 'Private QA build flag scope/report/restore missing.' }
$checks.Add('private QA Spin build switch defaults OFF; explicit verified clip/backend/health required, report and process environment restored')

foreach ($path in @($workflowPath, (Join-Path $qaRoot 'QaWorkflowCore.psm1'), $PSCommandPath)) {
  $tokens = $null
  $parseErrors = $null
  [System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$parseErrors) | Out-Null
  if ($parseErrors.Count -gt 0) { throw "PowerShell parse error in ${path}: $($parseErrors.Message -join '; ')" }
}
$checks.Add('workflow, core module, and test script parse without errors')

Write-Output "PASS: $($checks.Count) prepared-stage workflow checks"
$checks | ForEach-Object { Write-Output " - $_" }
