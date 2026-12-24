param(
  [Parameter(Mandatory = $true)][ValidateNotNullOrEmpty()][string]$AndroidSerial,
  [Parameter(Mandatory = $true)][ValidateNotNullOrEmpty()][string]$BuildLabel,
  [Parameter(Mandatory = $true)][switch]$DeviceReleasedForQA,
  [ValidateRange(1, 20)][int]$Runs = 10,
  [string]$PackageName = "com.uokay.app",
  [string]$OutputDirectory
)

$ErrorActionPreference = "Stop"
if (-not $DeviceReleasedForQA) { throw "Release the exact device for QA first, then pass -DeviceReleasedForQA." }

$Adb = (Get-Command adb -ErrorAction Stop).Source
$Maestro = (Get-Command maestro -ErrorAction Stop).Source
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$Flow = Join-Path $RepoRoot ".maestro\flows\performance-navigation-smoke.yaml"
if (-not (Test-Path -LiteralPath $Flow -PathType Leaf)) { throw "Missing navigation flow: $Flow" }
if ((Get-Content -LiteralPath $Flow -Raw) -match "(?m)^\s*-\s*(launchApp|setPermissions):") { throw "Could not validate permission-safe flow. Prelaunch manually; do not use Maestro launchApp or setPermissions." }

$DeviceRows = @(& $Adb devices -l)
if ($LASTEXITCODE -ne 0) { throw "adb devices failed." }
$DeviceRow = $DeviceRows | Where-Object { $_ -match "^$([regex]::Escape($AndroidSerial))\s+device\b" } | Select-Object -First 1
if (-not $DeviceRow) { throw "The explicitly selected serial is not an authorized, online adb device: $AndroidSerial" }

$PackagePath = @(& $Adb -s $AndroidSerial shell pm path $PackageName 2>&1)
if ($LASTEXITCODE -ne 0 -or -not ($PackagePath -match "^package:")) { throw "Package $PackageName is not installed on $AndroidSerial." }
$RunningPid = @(& $Adb -s $AndroidSerial shell pidof $PackageName 2>&1)
if ($LASTEXITCODE -ne 0 -or -not (($RunningPid -join " ").Trim())) { throw "Open the already-installed app manually on the released device before measuring; the runner will not launch it to create a baseline." }

function Get-PackageIdentity {
  $Info = @(& $Adb -s $AndroidSerial shell dumpsys package $PackageName 2>&1)
  if ($LASTEXITCODE -ne 0) { throw "Could not read installed package identity." }
  $Text = $Info -join "`n"
  $Code = [regex]::Match($Text, "(?m)\bversionCode=(\d+)")
  $Name = [regex]::Match($Text, "(?m)\bversionName=([^\s]+)")
  if (-not $Code.Success) { throw "Installed versionCode was not available." }
  return [pscustomobject]@{ VersionCode = $Code.Groups[1].Value; VersionName = if ($Name.Success) { $Name.Groups[1].Value } else { "unavailable" } }
}

function Get-TotalPssKb {
  $Info = @(& $Adb -s $AndroidSerial shell dumpsys meminfo $PackageName 2>&1)
  if ($LASTEXITCODE -ne 0) { throw "dumpsys meminfo failed for $PackageName." }
  $Match = [regex]::Match(($Info -join "`n"), "(?im)^\s*TOTAL\s+PSS:\s*([\d,]+)")
  if (-not $Match.Success) { throw "Could not parse TOTAL PSS from dumpsys meminfo." }
  return [int64]($Match.Groups[1].Value -replace ",", "")
}

function Get-Median([int64[]]$Values) {
  $Sorted = @($Values | Sort-Object)
  if ($Sorted.Count -eq 0) { throw "Cannot calculate a median from no samples." }
  $Middle = [int][math]::Floor($Sorted.Count / 2)
  if ($Sorted.Count % 2) { return [int64]$Sorted[$Middle] }
  return [int64][math]::Round(($Sorted[$Middle - 1] + $Sorted[$Middle]) / 2)
}

if (-not $OutputDirectory) {
  $Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $SafeSerial = $AndroidSerial -replace "[^A-Za-z0-9_.-]", "_"
  $OutputDirectory = Join-Path $env:TEMP "uokay-mobile-ux-qa\$Stamp-$SafeSerial"
}
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

$Identity = Get-PackageIdentity
$null = & $Adb -s $AndroidSerial shell dumpsys gfxinfo $PackageName reset
if ($LASTEXITCODE -ne 0) { throw "Could not reset the gfxinfo measurement counters." }
$Samples = [System.Collections.Generic.List[object]]::new()
for ($BaselineIndex = 1; $BaselineIndex -le 3; $BaselineIndex++) {
  if ($BaselineIndex -gt 1) { Start-Sleep -Seconds 2 }
  $Samples.Add([pscustomobject]@{
    Cycle = 0
    Kind = "warm-baseline"
    PssKb = (Get-TotalPssKb)
    WallSeconds = 0
    TimestampUtc = [DateTime]::UtcNow.ToString("o")
  })
}
$Meta = [pscustomobject]@{
  DeviceSerial = $AndroidSerial
  PackageName = $PackageName
  BuildLabel = $BuildLabel
  VersionCode = $Identity.VersionCode
  VersionName = $Identity.VersionName
  Runs = $Runs
  Flow = $Flow
  Note = "BuildLabel is operator-provided metadata and does not prove binary source SHA."
  StartedUtc = [DateTime]::UtcNow.ToString("o")
}
$Meta | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $OutputDirectory "run.json") -Encoding utf8

for ($Cycle = 1; $Cycle -le $Runs; $Cycle++) {
  $CurrentIdentity = Get-PackageIdentity
  if ($CurrentIdentity.VersionCode -ne $Identity.VersionCode -or $CurrentIdentity.VersionName -ne $Identity.VersionName) {
    throw "Installed package identity changed during the run; stopping before another flow."
  }
  $LogPath = Join-Path $OutputDirectory ("maestro-cycle-{0:D2}.log" -f $Cycle)
  $Timer = [System.Diagnostics.Stopwatch]::StartNew()
  & $Maestro --device $AndroidSerial test $Flow 2>&1 | Tee-Object -FilePath $LogPath | Out-Null
  $ExitCode = $LASTEXITCODE
  $Timer.Stop()
  if ($ExitCode -ne 0) { throw "Maestro cycle $Cycle failed with exit code $ExitCode. See $LogPath" }
  $Samples.Add([pscustomobject]@{
    Cycle = $Cycle
    Kind = "after-navigation"
    PssKb = (Get-TotalPssKb)
    WallSeconds = [math]::Round($Timer.Elapsed.TotalSeconds, 3)
    TimestampUtc = [DateTime]::UtcNow.ToString("o")
  })
}

$Samples | Export-Csv -LiteralPath (Join-Path $OutputDirectory "samples.csv") -NoTypeInformation -Encoding utf8
$WarmPss = Get-Median([int64[]]@($Samples | Where-Object Kind -eq "warm-baseline" | ForEach-Object PssKb))
$FinalPss = Get-Median([int64[]]@($Samples | Where-Object Kind -eq "after-navigation" | Select-Object -Last 3 | ForEach-Object PssKb))
$PssDeltaKb = $FinalPss - $WarmPss
$GrowthPercent = if ($WarmPss -gt 0) { [math]::Round(($PssDeltaKb / $WarmPss) * 100, 2) } else { $null }
$Summary = [pscustomobject]@{
  WarmBaselineMedianPssKb = $WarmPss
  FinalThreeMedianPssKb = $FinalPss
  DeltaPssKb = $PssDeltaKb
  GrowthPercent = $GrowthPercent
  MeasuredAtUtc = [DateTime]::UtcNow.ToString("o")
  Note = "Compare with provisional targets in docs/mobile-performance-ux-qa.md; this summary is not a pass/fail device certification."
}
$Summary | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $OutputDirectory "summary.json") -Encoding utf8
$FrameStats = @(& $Adb -s $AndroidSerial shell dumpsys gfxinfo $PackageName framestats 2>&1)
if ($LASTEXITCODE -ne 0) { throw "Could not collect gfxinfo framestats." }
$FrameStats | Set-Content -LiteralPath (Join-Path $OutputDirectory "gfxinfo-framestats.txt") -Encoding utf8
Write-Output "QA evidence written to $OutputDirectory"
Write-Output "Recorded $Runs safe navigation cycles for $PackageName ($($Identity.VersionName), versionCode $($Identity.VersionCode)); build label: $BuildLabel"
Write-Output "Warm baseline median: $WarmPss KB; final median: $FinalPss KB; delta: $PssDeltaKb KB ($GrowthPercent%). Review the raw samples and device-specific provisional targets."
