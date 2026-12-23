param(
  [Parameter(Mandatory=$true)][string]$ApiImage,
  [Parameter(Mandatory=$true)][string]$GatewayImage
)
# Disposable proxy/header fixture. No actual API, database, accounts, or public
# listener. Only synthetic addresses/hosts and Windows loopback.
$ErrorActionPreference = 'Stop'
if ($ApiImage -notmatch '^uokay-api-private-qa:[a-zA-Z0-9._-]+$') { throw 'Use an already-built private QA image.' }
if ($GatewayImage -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Pass the locally cached gateway image ID, not a remote image name.' }
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$suffix = [Guid]::NewGuid().ToString('N').Substring(0,12)
$network = "uokay-geo-ingress-$suffix"
$echo = "uokay-geo-echo-$suffix"
$gateway = "uokay-geo-gateway-$suffix"
$temp = Join-Path ([IO.Path]::GetTempPath()) "$gateway.conf"
$networkCreated = $false
$echoCreated = $false
$gatewayCreated = $false
function Invoke-DockerChecked([string[]]$ArgsList) {
  $result = & docker @ArgsList
  if ($LASTEXITCODE -ne 0) { throw "Docker fixture command failed: $($ArgsList[0])" }
  return $result
}
function Assert-Headers($actual, [string]$expected) {
  if ([string]$actual.geo -cne $expected -or [string]$actual.forwarded -cne $expected -or !$actual.proxyAuthenticated) {
    throw 'Unexpected sanitized upstream headers'
  }
}
try {
  Invoke-DockerChecked @('network','create',$network) | Out-Null
  $networkCreated = $true
  $inspection = Invoke-DockerChecked @('network','inspect',$network) | ConvertFrom-Json
  $peer = $inspection[0].IPAM.Config[0].Gateway
  if ($peer -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { throw 'Fixture gateway peer is not IPv4.' }
  $hostname = 'uokay-geo-fixture.invalid'
  $template = Get-Content -LiteralPath (Join-Path $root 'docker\nginx-private-qa-location.template.conf') -Raw
  $bytes = [byte[]]::new(32)
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $token = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $rendered = $template.Replace('__VERIFIED_HOST_BRIDGE_PEER__', $peer).Replace('__APPROVED_TUNNEL_HOSTNAME__', $hostname).Replace('__GEOIP_PROXY_TOKEN__', $token)
  [IO.File]::WriteAllText($temp, $rendered, [Text.UTF8Encoding]::new($false))
  $server = "require('http').createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({geo:req.headers['x-uokay-geo-client-ip']||'',forwarded:req.headers['x-forwarded-for']||'',proxyAuthenticated:req.headers['x-uokay-geo-proxy-auth']==='$token'}));}).listen(8080,'0.0.0.0')"
  Invoke-DockerChecked @('run','--pull','never','-d','--name',$echo,'--network',$network,'--network-alias','api','--network-alias','admin','--network-alias','website','--entrypoint','node',$ApiImage,'-e',$server) | Out-Null
  $echoCreated = $true
  Invoke-DockerChecked @('run','--pull','never','-d','--name',$gateway,'--network',$network,'-p','127.0.0.1::80','--mount',"type=bind,source=$temp,target=/etc/nginx/conf.d/default.conf,readonly",$GatewayImage) | Out-Null
  $gatewayCreated = $true
  $portBinding = (Invoke-DockerChecked @('port',$gateway,'80/tcp')) -join ''
  if ($portBinding -notmatch '^127\.0\.0\.1:(\d+)$') { throw 'Fixture is not bound exclusively to loopback.' }
  $uri = "http://127.0.0.1:$($Matches[1])/api/echo"
  $base = @{'Host'=$hostname; 'X-Forwarded-For'='1.1.1.1'; 'X-UOkay-Geo-Client-IP'='1.0.0.1'; 'X-UOkay-Geo-Proxy-Auth'='forged'}
  for ($i=0;$i -lt 20;$i++) {
    try { $r = Invoke-RestMethod -Uri $uri -Headers $base -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 500 }
  }
  if (!$r) { throw 'Disposable gateway startup did not complete.' }
  Assert-Headers $r ''
  $approved = $base.Clone(); $approved['CF-Connecting-IP']='8.8.8.8'
  Assert-Headers (Invoke-RestMethod -Uri $uri -Headers $approved -TimeoutSec 3) '8.8.8.8'
  $wrongHost = $approved.Clone(); $wrongHost['Host']='other.invalid'
  Assert-Headers (Invoke-RestMethod -Uri $uri -Headers $wrongHost -TimeoutSec 3) ''
  $multi = $approved.Clone(); $multi['CF-Connecting-IP']='8.8.8.8, 1.1.1.1'
  Assert-Headers (Invoke-RestMethod -Uri $uri -Headers $multi -TimeoutSec 3) ''
  $sibling = "fetch('http://$gateway/api/echo',{headers:{Host:'$hostname','CF-Connecting-IP':'8.8.8.8','X-Forwarded-For':'1.1.1.1','X-UOkay-Geo-Client-IP':'1.0.0.1'}}).then(r=>r.json()).then(x=>{if(x.geo||x.forwarded)process.exit(2)}).catch(()=>process.exit(3))"
  Invoke-DockerChecked @('run','--pull','never','--rm','--network',$network,'--entrypoint','node',$ApiImage,'-e',$sibling) | Out-Null
  Write-Output '5 isolated gateway checks passed: missing header, exact ingress, wrong hostname, malformed chain, untrusted sibling.'
} finally {
  if ($gatewayCreated) { & docker rm -f $gateway | Out-Null }
  if ($echoCreated) { & docker rm -f $echo | Out-Null }
  if ($networkCreated) { & docker network rm $network | Out-Null }
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
}

