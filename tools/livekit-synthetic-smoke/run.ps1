param(
    [string]$Image = 'livekit/livekit-server@sha256:b0d5e14b41154c43a4b0128f58f82be2aa2ed1eaddbc4bb9aec2913b4fc23df2'
)
$ErrorActionPreference = 'Stop'
$suffix = [guid]::NewGuid().ToString('N').Substring(0, 12)
$network = "uokay-lk-smoke-$suffix"
$container = "uokay-lk-smoke-$suffix"
$temp = Join-Path ([IO.Path]::GetTempPath()) "uokay-lk-smoke-$suffix"
$apiKey = "smoke_$suffix"
$secretBytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($secretBytes)
$apiSecret = [Convert]::ToBase64String($secretBytes).TrimEnd('=').Replace('+','x').Replace('/','y')
[Array]::Clear($secretBytes, 0, $secretBytes.Length)
$rng.Dispose()
$networkCreated = $false
$containerCreated = $false
try {
    New-Item -ItemType Directory -Path $temp | Out-Null
    $config = @"
port: 7880
log_level: warn
bind_addresses:
  - 0.0.0.0
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50020
  use_external_ip: false
room:
  auto_create: false
keys:
  ${apiKey}: $apiSecret
"@
    $configPath = Join-Path $temp 'livekit.yaml'
    [IO.File]::WriteAllText($configPath, $config, [Text.UTF8Encoding]::new($false))
    $binary = Join-Path $PSScriptRoot 'smoke-linux-amd64'
    $oldGoos = $env:GOOS; $oldGoarch = $env:GOARCH; $oldCgo = $env:CGO_ENABLED
    try {
        $env:GOOS = 'linux'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
        Push-Location $PSScriptRoot
        go build -trimpath -o $binary .
        if ($LASTEXITCODE -ne 0) { throw 'Could not build the pinned synthetic LiveKit client.' }
    }
    finally {
        if ((Get-Location).Path -eq $PSScriptRoot) { Pop-Location }
        $env:GOOS = $oldGoos; $env:GOARCH = $oldGoarch; $env:CGO_ENABLED = $oldCgo
    }

    docker network create --internal $network | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated internal Docker network.' }
    $networkCreated = $true
    $containerCreated = $true
    docker run -d --name $container --network $network --mount "type=bind,source=$configPath,target=/etc/livekit.yaml,readonly" $Image --config /etc/livekit.yaml | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Isolated LiveKit server did not start.' }
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        $state = docker inspect --format '{{.State.Running}}' $container 2>$null
        if ($state -eq 'true') { $ready = $true; break }
        if ($state -eq 'false') { throw 'Isolated LiveKit server exited before readiness.' }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) { throw 'Isolated LiveKit server did not enter running state.' }
    Start-Sleep -Seconds 2
    docker cp $binary "${container}:/tmp/livekit-synthetic-smoke" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not stage synthetic smoke binary in the isolated server container.' }
    $dockerPath = (Get-Command docker -ErrorAction Stop).Source
    $startInfo = [Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = $dockerPath
    $startInfo.Arguments = "exec -e `"LIVEKIT_API_KEY=$apiKey`" -e `"LIVEKIT_API_SECRET=$apiSecret`" $container /tmp/livekit-synthetic-smoke"
    $startInfo.UseShellExecute = $false
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $process = [Diagnostics.Process]::Start($startInfo)
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit(60000)) {
        $process.Kill()
        throw 'Synthetic LiveKit process exceeded its 60-second bound.'
    }
    $stdout = $stdoutTask.GetAwaiter().GetResult()
    $null = $stderrTask.GetAwaiter().GetResult()
    $exitCode = $process.ExitCode
    $process.Dispose()
    $apiKey = $null
    $apiSecret = $null
    if ($exitCode -ne 0) { throw "Synthetic LiveKit checks failed with exit code $exitCode." }
    $summary = $stdout -split "`r?`n" | Where-Object { $_ -like 'two_participants=*' } | Select-Object -Last 1
    if (-not $summary) { throw 'Synthetic LiveKit checks did not return a result summary.' }
    Write-Output $summary
}
finally {
    if ($containerCreated) { docker rm -f $container 2>$null | Out-Null }
    if ($networkCreated) { docker network rm $network 2>$null | Out-Null }
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
    $apiSecret = $null
}
