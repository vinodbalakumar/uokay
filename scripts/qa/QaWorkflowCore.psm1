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

Export-ModuleMember -Function Assert-QaPathWithinRoot, Assert-QaDeviceScope, Get-QaApkReport
