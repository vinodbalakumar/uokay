# Build-only recovery path for the private QA API. Never deploys services or
# connects to a database. Base cache must already exist and be audited.
param(
  [Parameter(Mandatory=$true)][string]$SourceRevision,
  [Parameter(Mandatory=$true)][string]$BaseTag,
  [Parameter(Mandatory=$true)][ValidatePattern('^sha256:[a-f0-9]{64}$')][string]$BaseImageId,
  [Parameter(Mandatory=$true)][string]$CandidateTag
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
function FreeRamGiB { (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB }
function ImageId([string]$tag) { (docker image inspect $tag --format '{{.Id}}' 2>$null) }
if ((FreeRamGiB) -lt 2.5) { throw 'Less than 2.5 GiB RAM free; defer cached image build.' }
if ((ImageId $BaseTag) -ne $BaseImageId) { throw 'Cached image ID differs from audited digest.' }
if (ImageId $CandidateTag) { throw 'Candidate tag already exists; use a unique tag.' }
$baseRevision = docker image inspect $BaseTag --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'
if ($baseRevision -notmatch '^[a-f0-9]{40}$') { throw 'Base image source label missing.' }
Push-Location -LiteralPath $repo
try {
  $revision = (git rev-parse --verify "$SourceRevision^{commit}").Trim()
  if ($LASTEXITCODE -ne 0 -or $revision -notmatch '^[a-f0-9]{40}$') { throw 'Source commit unavailable.' }
  $inputs = @('package.json','pnpm-workspace.yaml','tsconfig.base.json','patches','apps/api/package.json','packages/contracts/package.json','docker/api-private-qa.Dockerfile','docker/api-entrypoint.mjs')
  $changes = git diff --name-only $baseRevision $revision -- $inputs
  if ($LASTEXITCODE -ne 0 -or $changes) { throw "Cached dependency/build inputs changed; use normal frozen build instead. $changes" }
  $baseLock = (git show "${baseRevision}:pnpm-lock.yaml" | Out-String)
  $sourceLock = (git show "${revision}:pnpm-lock.yaml" | Out-String)
  if ($LASTEXITCODE -ne 0 -or !$baseLock -or !$sourceLock) { throw 'Could not read both lockfiles for filtered dependency validation.' }
  function LockImporter([string]$lockText,[string]$importer) {
    $lines = $lockText -split "`n"
    $start = -1
    for ($i=0; $i -lt $lines.Length; $i++) { if ($lines[$i] -match ("^  " + [regex]::Escape($importer) + ":\s*$")) { $start = $i; break } }
    if ($start -lt 0) { return $null }
    $end = $start + 1
    while ($end -lt $lines.Length -and $lines[$end] -notmatch '^  [^\s]') { $end++ }
    return ($lines[$start..($end-1)] -join "`n").TrimEnd()
  }
  foreach ($importer in @('apps/api','packages/contracts')) {
    if ((LockImporter $baseLock $importer) -cne (LockImporter $sourceLock $importer)) { throw "Filtered dependency importer changed: $importer" }
  }
  $lockStats = (git diff --numstat $baseRevision $revision -- pnpm-lock.yaml | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Could not inspect lockfile delta.' }
  if ($lockStats) {
    $parts = $lockStats -split '\s+'
    if ($parts.Length -lt 3 -or $parts[1] -ne '0') { throw 'Lockfile includes removals or rewrites; cached dependency build is unsafe.' }
  }
  $staging = Join-Path $env:TEMP ('uokay-api-cached-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $staging | Out-Null
  $archive = Join-Path $staging 'source.tar'
  $context = Join-Path $staging 'context'
  New-Item -ItemType Directory -Path $context | Out-Null
  $alias = 'uokay-api-cache-pinned:' + $BaseImageId.Substring(7)
  $aliasCreated = $false
  try {
    git archive --format=tar --output=$archive $revision apps/api/src apps/api/prisma/schema.prisma apps/api/prisma/migrations apps/api/prisma.config.ts apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/nest-cli.json packages/contracts/src packages/contracts/tsconfig.json docker/api-entrypoint.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Source archive failed.' }
    tar -xf $archive -C $context
    if ($LASTEXITCODE -ne 0) { throw 'Archive extraction failed.' }
    $sourceHash = (Get-FileHash -LiteralPath $archive).Hash.ToLowerInvariant()
    Copy-Item -LiteralPath "$repo\docker\api-private-qa-cached.Dockerfile" -Destination "$context\Dockerfile"
    Copy-Item -LiteralPath "$repo\docker\api-private-qa-cached.Dockerfile.dockerignore" -Destination "$context\.dockerignore"
    $existingAlias = ImageId $alias
    if ($existingAlias -and $existingAlias -ne $BaseImageId) { throw 'Digest alias collision.' }
    if (!$existingAlias) {
      docker tag $BaseImageId $alias
      if ($LASTEXITCODE -ne 0) { throw 'Could not create local digest alias.' }
      $aliasCreated = $true
    }
    if ((ImageId $alias) -ne $BaseImageId -or (FreeRamGiB) -lt 2.5) { throw 'Base pin or memory guard failed.' }
    Write-Host "Source $revision ; source-archive SHA256 $sourceHash ; cached image $BaseImageId"
    # Docker Desktop runs BuildKit in Linux. No dependency install, no network,
    # limited Node heap. Monitor available RAM from another console if needed.
    docker build --pull=false --network=none --progress=plain --build-arg "CACHE_BASE=$alias" --build-arg "SOURCE_REVISION=$revision" --build-arg "BASE_IMAGE_ID=$BaseImageId" --build-arg "SOURCE_ARCHIVE_SHA256=$sourceHash" -t $CandidateTag $context
    if ($LASTEXITCODE -ne 0) { throw 'Cached image build failed; live services unchanged.' }
    if ((ImageId $alias) -ne $BaseImageId) { throw 'Base alias changed; reject candidate.' }
    $actualRevision = docker image inspect $CandidateTag --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'
    if ($actualRevision -ne $revision) { throw 'Candidate source provenance mismatch.' }
    docker image inspect $CandidateTag --format '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}} {{.Config.User}} {{json .Config.Cmd}}'
  } finally {
    # Do not remove the original cached image. Only our alias is eligible and
    # only if the original tag continues to protect that exact image ID.
    if ($aliasCreated -and (ImageId $BaseTag) -eq $BaseImageId -and (ImageId $alias) -eq $BaseImageId) { docker image rm $alias | Out-Null }
    if (Test-Path -LiteralPath $staging) {
      $resolved = (Resolve-Path -LiteralPath $staging).Path
      $temp = (Resolve-Path -LiteralPath $env:TEMP).Path
      if ($resolved.StartsWith($temp + '\uokay-api-cached-', [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolved -Recurse -Force }
    }
  }
} finally { Pop-Location }
