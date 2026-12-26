Set-StrictMode -Version Latest

function Assert-QaPathWithinRoot {
  param([Parameter(Mandatory)][string]$Path, [Parameter(Mandatory)][string]$Root)
  $fullPath = [IO.Path]::GetFullPath($Path.Trim()).TrimEnd('\')
  $fullRoot = [IO.Path]::GetFullPath($Root).TrimEnd('\')
  if (-not $fullPath.StartsWith($fullRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "Path is outside its QA root: $fullPath"
  }
  return $fullPath
}

function Assert-QaPreparedStagePath {
  param([Parameter(Mandatory)][string]$Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { throw 'Prepared stage path is empty.' }
  $fullPath = [IO.Path]::GetFullPath($Path.Trim()).TrimEnd('\')
  if ($fullPath -cne 'C:\UOKAY\UOK temp') {
    throw "Prepared stage must be the canonical reusable C:\UOKAY\UOK temp slot: $fullPath"
  }
  return $fullPath
}

# pnpm may hash/truncate its physical virtual-store directory names on Windows.
# Identify the real package by its own metadata, not the parent folder prefix.
function Find-QaPnpmPackageDirectory {
  param([Parameter(Mandatory)][string]$Stage, [Parameter(Mandatory)][string]$Package, [Parameter(Mandatory)][string]$Version)
  $store = Assert-QaPathWithinRoot -Path (Join-Path $Stage 'node_modules\.pnpm') -Root $Stage
  $storeItem = Get-Item -LiteralPath $store -Force
  if (-not $storeItem.PSIsContainer -or ($storeItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'QA pnpm virtual store must be a real stage-local directory.' }
  $found = @(
    foreach ($entry in Get-ChildItem -LiteralPath $store -Directory) {
      if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      $candidate = Assert-QaPathWithinRoot -Path (Join-Path $entry.FullName "node_modules\$Package") -Root $store
      if (-not (Test-Path -LiteralPath $candidate -PathType Container)) { continue }
      $item = Get-Item -LiteralPath $candidate -Force
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      $manifest = Get-Item -LiteralPath (Join-Path $candidate 'package.json') -Force
      if ($manifest.PSIsContainer -or ($manifest.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Unsafe QA package manifest: $candidate" }
      $metadata = Get-Content -LiteralPath $manifest.FullName -Raw | ConvertFrom-Json
      if ($metadata.name -cne $Package -or $metadata.version -cne $Version) { throw "Unexpected QA package metadata: $candidate" }
      $candidate
    }
  )
  if ($found.Count -ne 1) { throw "Expected one locked $Package@$Version in the isolated pnpm store; found $($found.Count)." }
  return $found[0]
}

function Assert-QaCoreNativePathLength {
  param([Parameter(Mandatory)][string]$PackageDirectory)
  # AGP's CMake cache uses an eight-character hash; arm64-v8a is the longer ABI.
  # The observed native directory must fit the legacy Windows 248-character
  # mkdir boundary even when the OS long-path policy is disabled.
  $relative = 'android\.cxx\RelWithDebInfo\12345678\arm64-v8a\expo-modules-v2-build\CMakeFiles\expo-modules-v2.dir\expo-modules-v2\converter\decoders'
  $path = Join-Path $PackageDirectory $relative
  if ($path.Length -ge 248) { throw "Native Expo Modules Core directory path is $($path.Length) characters; shorten the stage-local pnpm virtual-store directory names before Gradle." }
  return $path.Length
}
function Set-QaGeneratedHermesCommandText {
  param([Parameter(Mandatory)][string]$GradleText, [Parameter(Mandatory)][string]$RelativeCompiler)
  # A stage-relative path has no spaces or cmd metacharacters and is resolved
  # by React Native's bundle task from the mobile project root.
  if ($RelativeCompiler -cnotmatch '^\.\./\.\./node_modules/\.pnpm/[A-Za-z0-9_.@+~-]+/node_modules/hermes-compiler/hermesc/win64-bin/hermesc\.exe$') {
    throw 'Unsafe stage-relative Hermes compiler command.'
  }
  $assignment = [regex]::new('(?m)^(?<indent>[ \t]*)hermesCommand\s*=\s*(?<value>[^\r\n]+)')
  $matches = $assignment.Matches($GradleText)
  if ($matches.Count -ne 1) { throw 'Expected exactly one generated Hermes command assignment.' }
  $value = $matches[0].Groups['value'].Value.Trim()
  $expected = "new File([""node"", ""--print"", ""require.resolve('hermes-compiler/package.json', { paths: [require.resolve('react-native/package.json')] })""].execute(null, rootDir).text.trim()).getParentFile().getAbsolutePath() + ""/hermesc/%OS-BIN%/hermesc"""
  $replacement = "'$RelativeCompiler'"
  if ($value -ceq $replacement) { return $GradleText }
  if ($value -cne $expected) { throw 'Unexpected generated Hermes command; refusing to overwrite.' }
  return $assignment.Replace($GradleText, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $match.Groups['indent'].Value + 'hermesCommand = ' + $replacement }, 1)
}

function Set-QaGeneratedHermesCommand {
  param([Parameter(Mandatory)][string]$Stage)
  $package = Find-QaPnpmPackageDirectory -Stage $Stage -Package 'hermes-compiler' -Version '260318099.0.5'
  $compiler = Assert-QaPathWithinRoot -Path (Join-Path $package 'hermesc\win64-bin\hermesc.exe') -Root $Stage
  $item = Get-Item -LiteralPath $compiler -Force
  if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe Hermes compiler executable.' }
  $mobile = Assert-QaPathWithinRoot -Path (Join-Path $Stage 'apps\mobile') -Root $Stage
  $relative = [IO.Path]::GetRelativePath($mobile,$compiler).Replace('\','/')
  $gradle = Join-Path $mobile 'android\app\build.gradle'
  $before = Get-Content -LiteralPath $gradle -Raw
  $updated = Set-QaGeneratedHermesCommandText -GradleText $before -RelativeCompiler $relative
  Push-Location $mobile
  try {
    $version = (& cmd.exe /c ($relative.Replace('/','\')) --version | Out-String)
    if ($LASTEXITCODE -ne 0 -or $version -notmatch 'HBC bytecode version:\s*99\b') { throw 'Locked stage-relative Hermes compiler did not execute with HBC99.' }
  } finally { Pop-Location }
  $beforeHash = (Get-FileHash -LiteralPath $gradle -Algorithm SHA256).Hash
  if ($updated -cne $before) { [IO.File]::WriteAllText($gradle,$updated,[Text.UTF8Encoding]::new($false)) }
  $afterHash = (Get-FileHash -LiteralPath $gradle -Algorithm SHA256).Hash
  return [pscustomobject]@{ RelativeCompiler=$relative; BytecodeVersion=99; BeforeSha256=$beforeHash; AfterSha256=$afterHash }
}
function Resolve-QaPrivateSpinVideoFlag {
  param([bool]$Enabled, [bool]$BackendVerified, [bool]$ClipVerified, [bool]$ApiHealthy)
  if (-not $Enabled) { return 'false' }
  if (-not ($BackendVerified -and $ClipVerified -and $ApiHealthy)) {
    throw 'Private Spin video requires explicit backend/account readiness, approved clip verification and healthy API.'
  }
  return 'true'
}

function Test-QaMemorySamples {
  param(
    [Parameter(Mandatory)][int[]]$SamplesMiB,
    [ValidateRange(1,65536)][int]$MinimumFreeMemoryMiB = 4000
  )
  if ($SamplesMiB.Count -lt 2) { return $false }
  return @($SamplesMiB | Where-Object { $_ -lt $MinimumFreeMemoryMiB }).Count -eq 0
}

function Get-QaStableMemorySamples {
  param(
    [ValidateRange(3500,65536)][int]$MinimumFreeMemoryMiB = 4000,
    [ValidateRange(1,60)][int]$DelaySeconds = 5,
    [ValidateRange(5,60)][int]$TimeoutSeconds = 60,
    [scriptblock]$ReadMemoryMiB = {
      $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
      [int][math]::Floor($os.FreePhysicalMemory / 1024)
    },
    [scriptblock]$WaitSeconds = { param([int]$Seconds) Start-Sleep -Seconds $Seconds }
  )
  if ($TimeoutSeconds -lt $DelaySeconds) { throw 'Memory preflight timeout must allow at least one sample interval.' }
  $samples = [Collections.Generic.List[int]]::new()
  $maxSamples = 1 + [int][math]::Floor($TimeoutSeconds / $DelaySeconds)
  $clock = [System.Diagnostics.Stopwatch]::StartNew()
  $stable = $false
  for ($index = 0; $index -lt $maxSamples; $index++) {
    if ($index -gt 0 -and $clock.Elapsed.TotalSeconds -gt $TimeoutSeconds) { break }
    $reading = @(& $ReadMemoryMiB)
    if ($reading.Count -ne 1 -or $null -eq $reading[0] -or $reading[0] -isnot [int] -or $reading[0] -lt 0) {
      throw 'Memory preflight could not read a valid free-MiB sample.'
    }
    $samples.Add($reading[0])
    if ($clock.Elapsed.TotalSeconds -gt $TimeoutSeconds) { break }
    # JVM teardown may briefly reduce available memory. Only the latest two
    # consecutive, individually qualifying samples may release the guard.
    $tail = @($samples | Select-Object -Last 2)
    if (Test-QaMemorySamples -SamplesMiB $tail -MinimumFreeMemoryMiB $MinimumFreeMemoryMiB) {
      $stable = $true
      break
    }
    if ($index -ge $maxSamples - 1 -or $clock.Elapsed.TotalSeconds + $DelaySeconds -gt $TimeoutSeconds) { break }
    & $WaitSeconds $DelaySeconds | Out-Null
  }
  [pscustomobject]@{ Stable = $stable; SamplesMiB = $samples.ToArray() }
}

function Resolve-QaArchitectures {
  param([Parameter(Mandatory)][string[]]$Requested)
  $selected = @(@('arm64-v8a','x86_64') | Where-Object { $Requested -contains $_ })
  if ($selected.Count -eq 0) { throw 'Select at least one supported Android ABI.' }
  return $selected
}

function Assert-QaGeneratedAndroidConfig {
  param(
    [Parameter(Mandatory)][string]$ManifestText,
    [Parameter(Mandatory)][string]$GradleText,
    [Parameter(Mandatory)][string]$Package,
    [Parameter(Mandatory)][string]$AdMobAppId,
    [Parameter(Mandatory)][string[]]$BlockedPermissions
  )
  if ($Package -cne 'com.uokay.app') { throw "Unexpected QA Android package: $Package" }
  if ($AdMobAppId -cne 'ca-app-pub-3940256099942544~3347511713') { throw 'Prepared Android config does not use the Google sample AdMob app ID.' }
  if ($BlockedPermissions -notcontains 'com.google.android.gms.permission.AD_ID') { throw 'Android config does not block the advertising ID permission.' }
  if ($ManifestText -notmatch '<uses-permission\s+android:name="android\.permission\.INTERNET"') { throw 'Generated Android manifest has no INTERNET permission.' }
  $adMetadata = '<meta-data\b(?=[^>]*android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID")(?=[^>]*android:value="' + [regex]::Escape($AdMobAppId) + '")[^>]*>'
  if ($ManifestText -notmatch $adMetadata) { throw 'Generated Android manifest does not contain the configured Google sample AdMob app ID.' }
  $adIdPermissionPattern = '<uses-permission\b(?=[^>]*android:name="com\.google\.android\.gms\.permission\.AD_ID")[^>]*>'
  $adIdPermissions = @([regex]::Matches($ManifestText, $adIdPermissionPattern))
  if ($adIdPermissions.Count -ne 1 -or $adIdPermissions[0].Value -notmatch 'tools:node="remove"') { throw 'Generated Android manifest does not exclusively remove AD_ID permission.' }
  $appId = 'applicationId\s+["'']' + [regex]::Escape($Package) + '["'']'
  if ($GradleText -notmatch $appId) { throw 'Generated Android Gradle config does not match the configured package.' }
  return $true
}

function Assert-QaDeviceScope {
  param([string[]]$DeviceLines, [Parameter(Mandatory)][scriptblock]$ResolveAvdName)
  $devices = @($DeviceLines | Where-Object { $_ -match '^emulator-\d+\s+device$' })
  if ($devices.Count -gt 1) { throw 'Multiple connected emulators; refusing to touch any of them.' }
  if ($devices.Count -eq 0) { return $null }
  $serial = ($devices[0] -split '\s+')[0]
  $name = & $ResolveAvdName $serial
  if ($name -cne 'UOkayAndroid10QA') { throw "Connected emulator is '$name'; refusing install or wipe." }
  return $serial
}

function Get-QaApkReport {
  param(
    [Parameter(Mandatory)][string]$Apk,
    [Parameter(Mandatory)][string]$Signer,
    [Parameter(Mandatory)][string]$Aapt,
    [Parameter(Mandatory)][ValidateSet('arm64-v8a','x86_64')][string]$Architecture,
    [string]$ApiUrl = 'https://vinodbalakumar.com'
  )
  $Apk = (Resolve-Path -LiteralPath $Apk).Path
  $signature = & $Signer verify --verbose --print-certs $Apk 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0 -or $signature -notmatch 'Verified using v2 scheme') { throw "APK signature verification failed: $Apk" }
  $badging = (& $Aapt dump badging $Apk 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0 -or $badging -notmatch "package: name='com\.uokay\.app'.*versionCode='1'.*versionName='0\.1\.0'") { throw "Unexpected APK package/version: $Apk" }
  if ($badging -notmatch "sdkVersion:'24'" -or $badging -notmatch "targetSdkVersion:'36'" -or $badging -notmatch "native-code: '$Architecture'") { throw "Unexpected APK SDK metadata or ABI for $Architecture." }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($Apk)
  try {
    $bundle = $zip.GetEntry('assets/index.android.bundle')
    if (-not $bundle) { throw 'APK JS bundle is missing.' }
    $reader = [IO.StreamReader]::new($bundle.Open())
    try { $hasApi = $reader.ReadToEnd().Contains($ApiUrl) } finally { $reader.Dispose() }
    if (-not $hasApi) { throw 'Approved API URL not found in embedded JS bundle.' }
  } finally { $zip.Dispose() }
  [pscustomobject]@{
    Path = $Apk
    Architecture = $Architecture
    SHA256 = (Get-FileHash -LiteralPath $Apk -Algorithm SHA256).Hash
    Bytes = (Get-Item -LiteralPath $Apk).Length
    Signature = 'verified-v2'
    CertificateSha256 = [regex]::Match($signature, 'certificate SHA-256 digest: ([0-9a-fA-F]+)').Groups[1].Value
    Package = 'com.uokay.app'
    Version = '0.1.0 (1)'
    MinSdk = 24
    TargetSdk = 36
    ApiOrigin = $ApiUrl
  }
}

# The pinned MainApplication template must not erase actual CNG native package
# registrations. Accept only the recognized registrations whose generated class
# exists, and reject drift rather than silently packaging an unavailable bridge.
function Merge-QaMainApplicationRegistrations {
  param(
    [Parameter(Mandatory)][string]$Template,
    [Parameter(Mandatory)][string]$Generated,
    [Parameter(Mandatory)][hashtable]$GeneratedClassExists
  )
  $registrations = [ordered]@{
    CallBackgroundAudioPackage = 'add(CallBackgroundAudioPackage())'
    UOkayFacePresencePackage = 'add(io.livekit.reactnative.webrtc.UOkayFacePresencePackage())'
    WaitingOverlayPackage = 'add(WaitingOverlayPackage())'
  }
  $knownLines = @($registrations.Values)
  foreach ($text in @($Template,$Generated)) {
    $actualAdds = [regex]::Matches($text, '(?m)^\s*(add\([^\r\n]+\))\s*$')
    foreach ($match in $actualAdds) {
      if ($knownLines -cnotcontains $match.Groups[1].Value) {
        throw "Unexpected native MainApplication registration: $($match.Groups[1].Value)"
      }
    }
  }
  $anchor = 'PackageList\(this\)\.packages\.apply\s*\{'
  if ([regex]::Matches($Template,$anchor).Count -ne 1 -or [regex]::Matches($Generated,$anchor).Count -ne 1) {
    throw 'Native MainApplication package registration anchor missing or duplicated.'
  }
  $merged = $Template
  foreach ($key in $registrations.Keys) {
    $line = $registrations[$key]
    $pattern = '(?m)^\s*' + [regex]::Escape($line) + '\s*$'
    $generatedCount = [regex]::Matches($Generated,$pattern).Count
    $templateCount = [regex]::Matches($merged,$pattern).Count
    $classExists = $GeneratedClassExists[$key] -eq $true
    if ($generatedCount -gt 1 -or $templateCount -gt 1) { throw "Duplicate native package registration: $key" }
    if ($classExists -ne ($generatedCount -eq 1)) { throw "Generated class and native registration disagree: $key" }
    if (-not $classExists -and $templateCount -gt 0) { throw "Template references missing generated native class: $key" }
    if ($classExists -and $templateCount -eq 0) {
      $merged = ([regex]::new($anchor)).Replace($merged, { param($match) $match.Value + "`n          " + $line },1)
    }
    if ([regex]::Matches($merged,$pattern).Count -ne $generatedCount) { throw "Native package registration reconciliation failed: $key" }
  }
  return $merged
}
Export-ModuleMember -Function Set-QaGeneratedHermesCommandText, Set-QaGeneratedHermesCommand, Find-QaPnpmPackageDirectory, Assert-QaCoreNativePathLength, Resolve-QaPrivateSpinVideoFlag, Assert-QaPathWithinRoot, Assert-QaPreparedStagePath, Test-QaMemorySamples, Get-QaStableMemorySamples, Resolve-QaArchitectures, Assert-QaGeneratedAndroidConfig, Merge-QaMainApplicationRegistrations, Assert-QaDeviceScope, Get-QaApkReport
