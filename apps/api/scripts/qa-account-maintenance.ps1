param(
  [switch]$Apply,
  [string]$CopySuffix,
  [string]$IssueSuffix
)

$ErrorActionPreference = "Stop"
$containerName = "uokay-local-api-1"
$allowlistPath = Join-Path $env:LOCALAPPDATA "UOkayQA\Maintenance\approved-targets.json"
$containerAllowlist = "/tmp/uokay-qa-maintenance/approved-targets.json"
$repoApi = Resolve-Path (Join-Path $PSScriptRoot "..")
$temporaryScript = "/workspace/apps/api/dist/scripts/qa-account-maintenance.once.ts"
$temporaryCore = "/workspace/apps/api/dist/src/qa-account-maintenance.js"
$containerScriptDir = "/workspace/apps/api/dist/scripts"
$containerTempDir = "/tmp/uokay-qa-maintenance"
$auditPath = Join-Path $env:LOCALAPPDATA "UOkayQA\Maintenance\maintenance-audit.jsonl"
$operatorSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$staged = $false
$coreStaged = $false

function Assert-PrivateAcl([string]$Path) {
  $acl = Get-Acl -LiteralPath $Path
  $allowed = @($operatorSid, "S-1-5-18", "S-1-5-32-544")
  foreach ($rule in $acl.Access) {
    $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if (($allowed -notcontains $sid) -or $rule.AccessControlType -ne "Allow") { throw "Protected QA ACL check failed." }
  }
}

function Write-MaintenanceAudit([string]$Event, [string]$OperationId, $Plan) {
  $record = [ordered]@{
    timestampUtc = [DateTime]::UtcNow.ToString("o")
    operationId = $OperationId
    event = $Event
    operatorSid = $operatorSid
    database = $databaseName
    planHash = $Plan.planHash
    existingCount = $Plan.existing.Count
    missingCount = $Plan.missingSuffixes.Count
    qaAccountsEnabled = $Plan.qaAccountsEnabled
    sessionsRevoked = $Plan.sessionsRevoked
  }
  $line = ($record | ConvertTo-Json -Compress) + "`n"
  [System.IO.File]::AppendAllText($auditPath, $line, [System.Text.UTF8Encoding]::new($false))
  icacls.exe $auditPath /inheritance:r /grant:r "*${operatorSid}:(F)" "*S-1-5-18:(F)" "*S-1-5-32-544:(F)" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "The protected operator audit file could not be secured." }
  Assert-PrivateAcl $auditPath
}

function Write-StoreBytesInPlace([string]$Path, [byte[]]$Bytes) {
  $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
  try {
    $stream.SetLength(0)
    $stream.Write($Bytes, 0, $Bytes.Length)
    $stream.Flush($true)
  } finally {
    $stream.Dispose()
  }
}

try {
  $inspection = (docker inspect $containerName | ConvertFrom-Json)[0]
  if (-not $inspection -or -not $inspection.Config.Image.StartsWith("uokay-api-private-qa:")) { throw "Private development API is unavailable." }
  $containerEnv = @{}
  foreach ($item in $inspection.Config.Env) {
    $parts = $item -split "=", 2
    if ($parts.Length -eq 2) { $containerEnv[$parts[0]] = $parts[1] }
  }
  if ($containerEnv["NODE_ENV"] -ne "development" -or $containerEnv["LOCAL_OTP_EXPOSE_CODE"] -eq "true") { throw "Development-only QA gates are not safe." }
  $credentialPath = $containerEnv["QA_OTP_CREDENTIALS_FILE"]
  $mount = $inspection.Mounts | Where-Object { $_.Destination -eq $credentialPath -and $_.Source -match "[\\/]UOkayQA[\\/]Otp[\\/]qa-credential\.json$" } | Select-Object -First 1
  if (-not $mount -or -not (Test-Path -LiteralPath $mount.Source) -or -not (Test-Path -LiteralPath $allowlistPath)) { throw "Protected QA files are incomplete." }
  Assert-PrivateAcl (Split-Path -Parent $allowlistPath)
  Assert-PrivateAcl $allowlistPath
  Assert-PrivateAcl (Split-Path -Parent $mount.Source)
  Assert-PrivateAcl $mount.Source

  if ($CopySuffix) {
    if ($IssueSuffix) { throw "Credential retrieval and temporary code issuance are separate operations." }
    if ($CopySuffix -notmatch '^\d{4}$') { throw "A four-digit suffix is required." }
    $targets = (Get-Content -LiteralPath $allowlistPath -Raw | ConvertFrom-Json).accounts
    $credentials = (Get-Content -LiteralPath $mount.Source -Raw | ConvertFrom-Json).accounts
    $target = @($targets | Where-Object { $_.EndsWith($CopySuffix) })
    if ($target.Count -ne 1) { throw "No unique approved QA account matched." }
    $credential = @($credentials | Where-Object { $_.phoneE164 -eq $target[0] })
    if ($credential.Count -ne 1) { throw "No credential is available for that approved account." }
    Set-Clipboard -Value $credential[0].code
    Write-Output "Approved QA credential copied to the Windows clipboard. Paste into the QA sign-in field, then clear the clipboard."
    return
  }
  if ($IssueSuffix -and $IssueSuffix -notmatch '^\d{4}$') { throw "A four-digit approved suffix is required." }
  if ($IssueSuffix -and $Apply) { throw "Temporary code issuance and session maintenance are separate operations." }

  $databaseUrl = [UriBuilder]$containerEnv["DATABASE_URL"]
  if ($databaseUrl.Host -eq "localhost" -or $databaseUrl.Host -eq "127.0.0.1") { $databaseUrl.Host = "host.docker.internal" }
  $databaseName = $databaseUrl.Path.TrimStart("/")
  if (-not $databaseName -or $databaseName.Contains("/")) { throw "Database identity could not be verified." }

  $corePresent = docker exec $containerName sh -lc "test -s $temporaryCore"
  $coreAlreadyPresent = ($LASTEXITCODE -eq 0)
  if ($IssueSuffix) {
    $approvedRevision = "c0498c761c8b6cf708cddded06db23c0f0c6174f"
    $approvedImageId = "sha256:885076b9c503b079c51768181ae42eceb3cb2261fc5d646b4a789abb6944d6df"
    $imageMetadata = (docker image inspect $inspection.Config.Image | ConvertFrom-Json)[0]
    if ($imageMetadata.Config.Labels.'org.opencontainers.image.revision' -ne $approvedRevision -or $inspection.Image -ne $approvedImageId -or -not $coreAlreadyPresent) {
      throw "Temporary code issuance requires the exact verified API image and its compiled maintenance module."
    }
  } elseif ($coreAlreadyPresent) {
    throw "A maintenance source path already exists in the API container."
  }
  $existingScript = docker exec $containerName sh -lc "test -e $temporaryScript && exit 1 || exit 0"
  if ($LASTEXITCODE -ne 0) { throw "A maintenance script path already exists in the API container." }
  $scriptDirectoryPresent = docker exec $containerName sh -lc "test -d $containerScriptDir"
  if ($LASTEXITCODE -ne 0) {
    docker exec --user 0 $containerName mkdir -p $containerScriptDir | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Temporary maintenance directory could not be prepared." }
    $createdScriptDirectory = $true
  }
  $temporaryDirectoryPresent = docker exec $containerName sh -lc "test -e $containerTempDir"
  if ($LASTEXITCODE -eq 0) { throw "A previous QA maintenance staging directory exists. Inspect and clean it before retrying." }
  $staged = $true
  if (-not $IssueSuffix) {
    $compiledCore = Join-Path $repoApi "dist\src\qa-account-maintenance.js"
    if (-not (Test-Path -LiteralPath $compiledCore)) { throw "The verified maintenance module has not been built." }
    docker cp $compiledCore "${containerName}:$temporaryCore" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "The verified maintenance module could not be staged." }
    $coreStaged = $true
  }
  docker cp (Join-Path $repoApi "scripts\qa-account-maintenance.ts") "${containerName}:$temporaryScript" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Temporary QA maintenance script could not be staged." }
  $allowlistJson = [System.IO.File]::ReadAllText($allowlistPath)
  # Single quotes inside the JavaScript survive Windows PowerShell 5.1 native argument parsing.
  $allowlistWriter = "const fs=require('node:fs');const d='/tmp/uokay-qa-maintenance';const p=d+'/approved-targets.json';fs.mkdirSync(d,{recursive:true,mode:0o700});fs.writeFileSync(p,fs.readFileSync(0,'utf8'),{mode:0o600});fs.chmodSync(d,0o700);fs.chmodSync(p,0o600);"
  $allowlistJson | docker exec -i $containerName node -e $allowlistWriter
  if ($LASTEXITCODE -ne 0) { throw "Temporary QA allowlist could not be staged privately." }

  $baseArgs = @(
    "exec", "-w", "/workspace/apps/api",
    "-e", "UOKAY_QA_MAINTENANCE_WRAPPER=verified",
    "-e", "QA_MAINTENANCE_ALLOWLIST_FILE=$containerAllowlist",
    "-e", "QA_MAINTENANCE_CREDENTIAL_STORE=$credentialPath",
    "-e", "QA_MAINTENANCE_EXPECTED_DATABASE=$databaseName",
    "-e", "QA_MAINTENANCE_DOCKER_IMAGE=$($inspection.Config.Image)",
    "-e", "QA_MAINTENANCE_OPERATOR_SID=$operatorSid"
  )
  $dryArgs = $baseArgs + @($containerName, "node_modules/.bin/tsx", $temporaryScript)
  # Windows PowerShell 5.1 treats native stderr as an ErrorRecord. Capture it without throwing, then check exit status.
  $savedErrorPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    $dryOutput = & docker @dryArgs 2>&1
    $dryExitCode = $LASTEXITCODE
  } finally { $ErrorActionPreference = $savedErrorPreference }
  if ($dryExitCode -ne 0) { throw "The read-only QA maintenance preflight failed." }
  $dryText = ($dryOutput | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
  Write-Output $dryText
  $planLine = @($dryText -split "`r?`n" | Where-Object { $_.StartsWith("QA_MAINTENANCE_PLAN ") }) | Select-Object -Last 1
  if (-not $planLine) { throw "The QA dry-run did not return a validated plan." }
  $plan = $planLine.Substring("QA_MAINTENANCE_PLAN ".Length) | ConvertFrom-Json
  if ($IssueSuffix) {
    $confirmation = Read-Host "Type ISSUE QA CODE for approved account ending $IssueSuffix"
    if ($confirmation -cne "ISSUE QA CODE") { throw "Confirmation did not match; no temporary code was issued." }
    $issueArgs = $baseArgs + @(
      "-e", "UOKAY_QA_MAINTENANCE_ISSUE_APPROVED=true",
      "-e", "QA_MAINTENANCE_TARGET_SUFFIX=$IssueSuffix",
      $containerName, "node_modules/.bin/tsx", $temporaryScript, "--issue-code"
    )
    $savedErrorPreference = $ErrorActionPreference
    try {
      $ErrorActionPreference = "Continue"
      $issueOutput = & docker @issueArgs 2>&1
      $issueExitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $savedErrorPreference }
    if ($issueExitCode -ne 0) { throw "Protected temporary QA code issuance failed." }
    $issueText = ($issueOutput | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
    $codeLine = @($issueText -split "`r?`n" | Where-Object { $_.StartsWith("QA_OTP_CODE_B64 ") }) | Select-Object -Last 1
    if (-not $codeLine) { throw "The operator did not receive a temporary QA code." }
    $code = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($codeLine.Substring("QA_OTP_CODE_B64 ".Length)))
    if ($code -notmatch '^\d{6}$') { throw "The temporary QA code format was invalid." }
    Set-Clipboard -Value $code
    Write-Output "A six-digit QA code was copied to the Windows clipboard. It expires in five minutes and is usable once; paste it into the QA sign-in field, then clear the clipboard."
    return
  }
  if ($Apply) {
    $confirmation = Read-Host "Type RESET QA SESSIONS to apply this scoped plan"
    if ($confirmation -cne "RESET QA SESSIONS") { throw "Confirmation did not match; no account changes were made." }
    $operationId = [Guid]::NewGuid().ToString("D")
    Write-MaintenanceAudit "prepared" $operationId $plan
    $prepareArgs = $baseArgs + @("-e", "UOKAY_QA_MAINTENANCE_APPROVED=true", $containerName, "node_modules/.bin/tsx", $temporaryScript, "--prepare")
    $prepareOutput = & docker @prepareArgs 2>&1
    $prepareExitCode = $LASTEXITCODE
    $prepareText = ($prepareOutput | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
    if ($prepareExitCode -ne 0) { throw "Protected per-account credential preparation failed." }
    $preparePlanLine = @($prepareText -split "`r?`n" | Where-Object { $_.StartsWith("QA_MAINTENANCE_PLAN ") }) | Select-Object -Last 1
    $credentialLine = @($prepareText -split "`r?`n" | Where-Object { $_.StartsWith("QA_CREDENTIAL_STORE_B64 ") }) | Select-Object -Last 1
    if (-not $preparePlanLine -or -not $credentialLine) { throw "Secure credential preparation did not return a complete plan." }
    $preparedPlan = $preparePlanLine.Substring("QA_MAINTENANCE_PLAN ".Length) | ConvertFrom-Json
    if ($preparedPlan.planHash -ne $plan.planHash) { throw "The QA account plan changed before credential staging." }
    $credentialBytes = [Convert]::FromBase64String($credentialLine.Substring("QA_CREDENTIAL_STORE_B64 ".Length))
    $credentialJson = [Text.Encoding]::UTF8.GetString($credentialBytes)
    $credentialDocument = $credentialJson | ConvertFrom-Json
    $approvedPhones = @((Get-Content -LiteralPath $allowlistPath -Raw | ConvertFrom-Json).accounts)
    if ($credentialDocument.accounts.Count -ne ($plan.existing.Count + $plan.missingSuffixes.Count) -or @($credentialDocument.accounts | Where-Object { $approvedPhones -notcontains $_.phoneE164 -or $_.code -notmatch '^[A-Za-z0-9_-]{43}$' }).Count -gt 0) {
      throw "Prepared QA credential scope did not match the approved accounts."
    }
    $originalCredentialBytes = [System.IO.File]::ReadAllBytes($mount.Source)
    Write-StoreBytesInPlace $mount.Source $credentialBytes
    Assert-PrivateAcl $mount.Source
    $storeCheck = docker exec $containerName node -e 'const fs=require("node:fs");const p=process.env.QA_OTP_CREDENTIALS_FILE;const x=JSON.parse(fs.readFileSync(p,"utf8"));const ok=Array.isArray(x.accounts)&&x.accounts.length>0&&x.accounts.every(a=>/^[A-Za-z0-9_-]{43}$/.test(a.code));console.log(JSON.stringify({ok,count:x.accounts?.length??0}));if(!ok)process.exit(2)'
    if ($LASTEXITCODE -ne 0 -or -not ($storeCheck | Select-String '"ok":true')) {
      Write-StoreBytesInPlace $mount.Source $originalCredentialBytes
      throw "The API container did not read the protected credential-store update."
    }
    try {
      $applyArgs = $baseArgs + @("-e", "UOKAY_QA_MAINTENANCE_APPROVED=true", "-e", "QA_MAINTENANCE_EXPECTED_PLAN_HASH=$($plan.planHash)", $containerName, "node_modules/.bin/tsx", $temporaryScript, "--apply")
      $applyOutput = & docker @applyArgs 2>&1
      $applyExitCode = $LASTEXITCODE
      $applyText = ($applyOutput | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
      Write-Output $applyText
      if ($applyExitCode -ne 0) { throw "The scoped QA maintenance transaction failed." }
      Assert-PrivateAcl $mount.Source
      Write-MaintenanceAudit "committed" $operationId $plan
    } catch {
      Write-MaintenanceAudit "failed-or-uncertain" $operationId $plan
      throw
    }
  }
} catch {
  Write-Warning ("QA maintenance stopped at script line {0} ({1})." -f $_.InvocationInfo.ScriptLineNumber, $_.Exception.GetType().Name)
  Write-Error "QA maintenance stopped before or during the scoped operation. Check the local private-QA configuration and transaction result before retrying."
  exit 2
} finally {
  if ($staged) {
    docker exec $containerName sh -lc "rm -f $containerAllowlist" | Out-Null
    docker exec --user 0 $containerName sh -lc "rm -f $temporaryScript" | Out-Null
    if ($coreStaged) { docker exec --user 0 $containerName sh -lc "rm -f $temporaryCore" | Out-Null }
    docker exec $containerName rmdir $containerTempDir 2>$null | Out-Null
    if ($createdScriptDirectory) { docker exec --user 0 $containerName rmdir $containerScriptDir 2>$null | Out-Null }
  }
}
