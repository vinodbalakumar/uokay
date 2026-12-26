[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Arm64Apk,
  [Parameter(Mandatory = $true)][string]$X86Apk,
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedArm64Sha256,
  [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedX86Sha256
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'QaWorkflowCore.psm1') -Force
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:LOCALAPPDATA + '\Android\Sdk' }
$bt = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $bt) { throw 'Android build-tools not found; artifact tests cannot run.' }
$signer = Join-Path $bt.FullName 'apksigner.bat'
$aapt = Join-Path $bt.FullName 'aapt.exe'
$checks = [Collections.Generic.List[string]]::new()

$safe = Assert-QaPathWithinRoot -Path 'C:\uqqa\android-test\out' -Root 'C:\uqqa'
if ($safe -cne 'C:\uqqa\android-test\out') { throw 'Path normalization failed.' }
$checks.Add('QA path containment accepts an in-root path')
$trimmed = Assert-QaPathWithinRoot -Path "C:\uqqa\android-test\out`r`n" -Root 'C:\uqqa'
if ($trimmed -cne 'C:\uqqa\android-test\out') { throw 'Path containment did not normalize CRLF metadata.' }
$checks.Add('QA path containment normalizes CRLF CMake cache paths')
try { Assert-QaPathWithinRoot -Path 'C:\uqqa-escape\out' -Root 'C:\uqqa' | Out-Null; throw 'Path containment accepted a sibling escape.' } catch { if ($_.Exception.Message -eq 'Path containment accepted a sibling escape.') { throw } }
$checks.Add('QA path containment rejects a sibling escape')

$device = Assert-QaDeviceScope -DeviceLines @('emulator-5554 device') -ResolveAvdName { param($serial) 'UOkayAndroid10QA' }
if ($device -cne 'emulator-5554') { throw 'QA emulator scope returned the wrong serial.' }
foreach ($rows in @(@('emulator-5556 device'), @('emulator-5554 device','emulator-5556 device'))) {
  $mustReject = $false
  try { Assert-QaDeviceScope -DeviceLines $rows -ResolveAvdName { param($serial) if ($serial -eq 'emulator-5556') { 'PersonalDevice' } else { 'UOkayAndroid10QA' } } | Out-Null } catch { $mustReject = $true }
  if (-not $mustReject) { throw 'Device scope accepted an unrelated or multiple emulator target.' }
}
$checks.Add('device guard accepts only the named QA emulator')

$arm = Get-QaApkReport -Apk $Arm64Apk -Signer $signer -Aapt $aapt -Architecture arm64-v8a
$x86 = Get-QaApkReport -Apk $X86Apk -Signer $signer -Aapt $aapt -Architecture x86_64
if ($arm.SHA256 -cne $ExpectedArm64Sha256.ToUpperInvariant() -or $x86.SHA256 -cne $ExpectedX86Sha256.ToUpperInvariant()) { throw 'Signed APK hash does not match the caller-supplied evidence.' }
$checks.Add('caller-selected signed ARM64 and x86_64 APKs pass signature, API, manifest, ABI, and SHA checks')
$wrongAbiRejected = $false
try { Get-QaApkReport -Apk $arm.Path -Signer $signer -Aapt $aapt -Architecture x86_64 | Out-Null } catch { $wrongAbiRejected = $true }
if (-not $wrongAbiRejected) { throw 'APK report accepted a mismatched ABI.' }
$checks.Add('APK report rejects an ABI mismatch')

$workflow = Get-Content (Join-Path $PSScriptRoot 'Invoke-AndroidQa.ps1') -Raw
if ($workflow -notmatch 'CMAKE_SUPPRESS_REGENERATION:\(BOOL\|UNINITIALIZED\)=ON' -or $workflow -notmatch 'RERUN_CMAKE' -or $workflow -notmatch "architecture -in @\('arm64-v8a','x86_64'\)" -or $workflow -notmatch 'WipeOnlyUOkayAndroid10QA') { throw 'Both-ABI CMake recovery or explicit wipe guard is missing.' }
$checks.Add('both-ABI CMake recovery and explicit wipe gate are present')
if (-not $workflow.Contains('$stageRoot = ''C:\UOKAY''') -or -not $workflow.Contains('Join-Path $stageRoot ''UOK temp''')) { throw 'Short generated-code staging path is missing.' }
$checks.Add('Android generated-code staging uses one short reusable slot')
if (-not $workflow.Contains("arguments '-DCMAKE_OBJECT_PATH_MAX=225'")) { throw 'CMake object path cap is missing for Windows generated code.' }
$checks.Add('generated CMake object paths are capped below Windows MAX_PATH')
if ($workflow -match '(?im)(storePassword|keyPassword|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY)') { throw 'Possible secret material found in workflow source.' }
$checks.Add('workflow source has no embedded signing secrets')

Write-Output "PASS: $($checks.Count) QA workflow checks"
$checks | ForEach-Object { Write-Output " - $_" }
Write-Output "ARM64 SHA-256: $($arm.SHA256)"
Write-Output "x86_64 SHA-256: $($x86.SHA256)"
