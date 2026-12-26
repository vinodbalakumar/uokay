$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'QaWorkflowCore.psm1') -Force
$checks = 0
$template = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'android-native\java\com\uokay\app\MainApplication.kt') -Raw
$anchor = 'PackageList(this).packages.apply {'
$bg = 'add(CallBackgroundAudioPackage())'
$face = 'add(io.livekit.reactnative.webrtc.UOkayFacePresencePackage())'
$wait = 'add(WaitingOverlayPackage())'
$onlyBg = @{CallBackgroundAudioPackage=$true; UOkayFacePresencePackage=$false; WaitingOverlayPackage=$false}
$none = @{CallBackgroundAudioPackage=$false; UOkayFacePresencePackage=$false; WaitingOverlayPackage=$false}
$all = @{CallBackgroundAudioPackage=$true; UOkayFacePresencePackage=$true; WaitingOverlayPackage=$true}
$generated = $template.Replace($anchor,"$anchor`n          $bg")
$output = Merge-QaMainApplicationRegistrations -Template $template -Generated $generated -GeneratedClassExists $onlyBg
if ([regex]::Matches($output,[regex]::Escape($bg)).Count -ne 1 -or $output.Contains($face) -or $output.Contains($wait)) { throw 'Background package not preserved exactly once.' }
$checks++
$repeated = Merge-QaMainApplicationRegistrations -Template $output -Generated $generated -GeneratedClassExists $onlyBg
if ($repeated -cne $output) { throw 'Registration reconciliation is not idempotent.' }
$checks++
if ((Merge-QaMainApplicationRegistrations -Template $template -Generated $template -GeneratedClassExists $none) -cne $template) { throw 'Historical generation without native classes changed.' }
$checks++
$fullGenerated = $template.Replace($anchor,"$anchor`n          $bg`n          $face`n          $wait")
$full = Merge-QaMainApplicationRegistrations -Template $template -Generated $fullGenerated -GeneratedClassExists $all
foreach ($line in @($bg,$face,$wait)) { if ([regex]::Matches($full,[regex]::Escape($line)).Count -ne 1) { throw "Missing or repeated $line" } }
$checks++
foreach ($case in @(
  @{Generated=$template; Classes=$onlyBg; Template=$template},
  @{Generated=$generated; Classes=$none; Template=$template},
  @{Generated=$generated.Replace($bg,"$bg`n          $bg"); Classes=$onlyBg; Template=$template},
  @{Generated=$generated.Replace($bg,"$bg`n          add(UnknownPackage())"); Classes=$onlyBg; Template=$template},
  @{Generated=$generated; Classes=$onlyBg; Template=$template.Replace($anchor,'unrecognized anchor')},
  @{Generated=$template; Classes=$none; Template=$output}
)) {
  $rejected = $false
  try { Merge-QaMainApplicationRegistrations -Template $case.Template -Generated $case.Generated -GeneratedClassExists $case.Classes | Out-Null } catch { $rejected=$true }
  if (-not $rejected) { throw 'Native registration drift was not rejected.' }
  $checks++
}
$runner = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Invoke-AndroidQa.ps1') -Raw
if (-not $runner.Contains('Merge-QaMainApplicationRegistrations -Template $templateMainApplication -Generated $generatedMainApplication -GeneratedClassExists $generatedClasses') -or
    -not $runner.Contains('[IO.File]::WriteAllText((Resolve-Path -LiteralPath $mainApplicationPath).Path, $mergedMainApplication)')) { throw 'Runner does not invoke the verified merge.' }
$checks++
"PASS: $checks MainApplication registration checks"
