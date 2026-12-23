[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$qaRoot = $PSScriptRoot
Import-Module (Join-Path $qaRoot 'QaWorkflowCore.psm1') -Force
$checks = [Collections.Generic.List[string]]::new()

$validStage = Assert-QaPreparedStagePath -Path 'C:\t\952406'
if ($validStage -cne 'C:\t\952406') { throw 'Canonical prepared stage path changed.' }
$checks.Add('canonical short prepared stage path is accepted')
foreach ($badPath in @('C:\Users\HP\projects\uokay', 'C:\t\952406\nested', 'C:\t\..\952406')) {
  $rejected = $false
  try { Assert-QaPreparedStagePath -Path $badPath | Out-Null } catch { $rejected = $true }
  if (-not $rejected) { throw "Unsafe prepared stage path was accepted: $badPath" }
}
$checks.Add('outside, nested, and traversal prepared paths are rejected')

if (-not (Test-QaMemorySamples -SamplesMiB @(4100,4050) -MinimumFreeMemoryMiB 4000)) { throw 'Stable memory samples were rejected.' }
if (Test-QaMemorySamples -SamplesMiB @(4200,3999) -MinimumFreeMemoryMiB 4000) { throw 'A below-guard memory sample was accepted.' }
if (Test-QaMemorySamples -SamplesMiB @(4200) -MinimumFreeMemoryMiB 4000) { throw 'A single memory sample was treated as stable.' }
$checks.Add('stable memory guard requires two readings at or above threshold')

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
foreach ($required in @('PreparedStage','Assert-QaPreparedStagePath','checkout --detach','diff --name-only','packages/contracts','pnpm-lock.yaml','17.6.1','prior Gradle/CMake output','qa-output','pnpm install --offline --frozen-lockfile','Get-QaStableMemorySamples','Test-QaMemorySamples','MinimumFreeMemoryMiB','STATUS: PAUSED','WipeOnlyUOkayAndroid10QA')) {
  if (-not $workflow.Contains($required)) { throw "Workflow is missing required prepared-stage behavior: $required" }
}
if ($workflow -match 'Expected x86_64 QA APK is missing') { throw 'Build-only flow still unconditionally requires x86_64.' }
if ($workflow -notmatch '\$InstallAndSmoke.*x86_64') { throw 'Emulator smoke is not gated on x86_64 selection.' }
if ($workflow -notmatch 'ls-remote origin refs/heads/develop' -or $workflow -match '(?im)git\s+clean\s+-') { throw 'Remote commit validation is missing or worktree cleanup was introduced.' }
$checks.Add('workflow has prepared-stage, per-ABI memory, pause, and selected-ABI guards')

foreach ($path in @($workflowPath, (Join-Path $qaRoot 'QaWorkflowCore.psm1'), $PSCommandPath)) {
  $tokens = $null
  $parseErrors = $null
  [System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$parseErrors) | Out-Null
  if ($parseErrors.Count -gt 0) { throw "PowerShell parse error in ${path}: $($parseErrors.Message -join '; ')" }
}
$checks.Add('workflow, core module, and test script parse without errors')

Write-Output "PASS: $($checks.Count) prepared-stage workflow checks"
$checks | ForEach-Object { Write-Output " - $_" }
