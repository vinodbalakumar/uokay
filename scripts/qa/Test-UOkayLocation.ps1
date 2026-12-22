param(
  [Parameter(Mandatory=$true)][string]$ApiImage,
  [Parameter(Mandatory=$true)][string]$DbIpPath
)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
if($ApiImage -notmatch '^uokay-api-private-qa:[a-zA-Z0-9.-]+$'){throw 'Pass an existing private QA image tag.'}
docker image inspect $ApiImage --format '{{.Id}}' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Private QA image not cached.'}
if(-not (Test-Path -LiteralPath (Join-Path $repo 'apps\api\dist\src\location-timestamps.js'))){throw 'Compile the isolated API before running this fixture.'}
$suffix=[Guid]::NewGuid().ToString('N').Substring(0,10)
$prefix="uokay-location-qa-$suffix";$net="$prefix-net";$pg="$prefix-pg"
$pass=[Guid]::NewGuid().ToString('N');$jwt=[Guid]::NewGuid().ToString('N')+[Guid]::NewGuid().ToString('N')
$db=('postgresql://locationqa:{0}@{1}:5432/locationqa' -f $pass,$pg);$image=$ApiImage
$mmdb=(Resolve-Path -LiteralPath $DbIpPath).Path
$dist=Join-Path $repo 'apps\api\dist\src'
$script=Join-Path $repo 'apps\api\scripts\location-integration.mjs'
if((Get-FileHash -LiteralPath $mmdb -Algorithm SHA1).Hash -ne 'A7403D07372B8165FA2012AD9FB8EF6AEA0B4A1E'){throw 'Approved DB-IP file checksum mismatch'}
$resources=@($pg)
function dk{ & docker @args; if($LASTEXITCODE -ne 0){throw 'Fixture Docker command failed'} }
try{
 dk network create --internal $net | Out-Null
 dk run -d --pull never --name $pg --network $net -e POSTGRES_USER=locationqa -e "POSTGRES_PASSWORD=$pass" -e POSTGRES_DB=locationqa -e TZ=America/Phoenix postgres:18 -c timezone=America/Phoenix | Out-Null
 $ready=$false;for($i=0;$i -lt 60;$i++){docker exec $pg pg_isready -U locationqa -d locationqa *> $null;if($LASTEXITCODE -eq 0){$ready=$true;break};Start-Sleep -Milliseconds 500};if(-not $ready){throw 'Fixture PG not ready'}
 dk run --rm --pull never --network $net -w /workspace/apps/api -e "DATABASE_URL=$db" --entrypoint node $image node_modules/prisma/build/index.js migrate deploy | Select-Object -Last 2
 foreach($profile in @('trusted','untrusted')){
  $api="$prefix-api-$profile"; $resources+=@($api);Write-Output "LOCATION PROFILE $profile"
  $cidrs=if($profile -eq 'trusted'){'127.0.0.1/32,::1/128'}else{''}
  dk create --pull never --name $api --network $net --mount ('type=bind,source={0},target=/tmp/qa-dbip.mmdb,readonly' -f $mmdb) -e "DATABASE_URL=$db" -e "JWT_ACCESS_SECRET=$jwt" -e TZ=America/Phoenix -e IP_GEOLOCATION_ENABLED=true -e IP_GEOLOCATION_PROVIDER=dbip -e IP_GEOLOCATION_DB_PATH=/tmp/qa-dbip.mmdb -e "GEOIP_TRUSTED_PROXY_CIDRS=$cidrs" -e QA_OTP_CREDENTIALS_FILE=/tmp/uokay-location-synthetic.json $image | Out-Null
  foreach($name in @('auth.service.js','account-privacy.service.js','users.js','profile.service.js','ip-geolocation.service.js','trusted-client-ip.js','location-timestamps.js')){dk cp (Join-Path $dist $name) ('{0}:/workspace/apps/api/dist/src/{1}' -f $api,$name)}
  dk start $api | Out-Null
  $ready=$false;for($i=0;$i -lt 60;$i++){docker exec $api node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" *> $null;if($LASTEXITCODE -eq 0){$ready=$true;break};Start-Sleep -Milliseconds 500};if(-not $ready){throw 'Fixture API not ready'}
  if($profile -eq 'trusted'){Get-Content -Raw -LiteralPath $script | docker exec -i -e EXPECT_TRUSTED=1 -e EXPECT_PATCHED=1 -w /workspace/apps/api $api node --input-type=module}
  else{Get-Content -Raw -LiteralPath $script | docker exec -i -e QA_START_INDEX=30 -e EXPECT_TRUSTED=0 -e EXPECT_PATCHED=1 -w /workspace/apps/api $api node --input-type=module}
  if($LASTEXITCODE -ne 0){throw "Location fixture failed ($profile)"}
  dk rm -f $api | Out-Null
 }
}finally{foreach($c in $resources){if((docker ps -a --filter "name=^/$c$" --format '{{.Names}}') -eq $c){docker rm -f $c | Out-Null}};docker network rm $net 2>$null|Out-Null;Write-Output 'Synthetic fixture cleanup finished'}
