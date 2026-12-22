param([Parameter(Mandatory = $true)][string]$ApiImage)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
if(-not (Test-Path -LiteralPath (Join-Path $repo 'apps\api\dist\src\call-media-rtc.js'))){throw 'Compile the isolated API source before this test.'}
# Use only a previously built local QA image, never pull from the Internet or use live data.
if($ApiImage -notmatch '^uokay-api-private-qa:[a-zA-Z0-9.-]+$'){throw 'Pass an existing private QA image tag.'}
docker image inspect $ApiImage --format '{{.Id}}' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Private QA image not available locally.'}
$suffix=[Guid]::NewGuid().ToString('N').Substring(0,10)
$prefix="uokay-rtc-qa-$suffix";$net="$prefix-net";$pg="$prefix-pg"
$pass=[Guid]::NewGuid().ToString('N');$jwt=[Guid]::NewGuid().ToString('N')+[Guid]::NewGuid().ToString('N');$key="qa$suffix";$secret=[Guid]::NewGuid().ToString('N')+[Guid]::NewGuid().ToString('N')
$db=('postgresql://rtcqa:{0}@{1}:5432/rtcqa' -f $pass,$pg);$image=$ApiImage
$dist=Join-Path $repo 'apps\api\dist\src'
$script=Join-Path $repo 'apps\api\scripts\call-media-signaling-integration.mjs'
$resources=@($pg)
function dk{ & docker @args; if($LASTEXITCODE -ne 0){throw 'Fixture Docker command failed'} }
try{
 dk network create --internal $net | Out-Null
 dk run -d --pull never --name $pg --network $net -e POSTGRES_USER=rtcqa -e "POSTGRES_PASSWORD=$pass" -e POSTGRES_DB=rtcqa postgres:18 | Out-Null
 $ready=$false; for($i=0;$i -lt 60;$i++){docker exec $pg pg_isready -U rtcqa -d rtcqa *> $null;if($LASTEXITCODE -eq 0){$ready=$true;break};Start-Sleep -Milliseconds 500};if(-not $ready){throw 'Fixture PG not ready'}
 dk run --rm --pull never --network $net -w /workspace/apps/api -e "DATABASE_URL=$db" --entrypoint node $image node_modules/prisma/build/index.js migrate deploy | Select-Object -Last 2
 foreach($profile in @('default','strict')){
   $lk="$prefix-lk-$profile";$api="$prefix-api-$profile";$resources+=@($api,$lk)
   Write-Output "PATCHED TEST PROFILE $profile"
   if($profile -eq 'strict'){
     $yaml='room:'+[Environment]::NewLine+'  auto_create: false'
     dk run -d --pull never --name $lk --network $net livekit/livekit-server:latest --config-body $yaml --bind 0.0.0.0 --keys ('{0}: {1}' -f $key,$secret) | Out-Null
   }else{dk run -d --pull never --name $lk --network $net livekit/livekit-server:latest --bind 0.0.0.0 --keys ('{0}: {1}' -f $key,$secret) | Out-Null}
   dk create --pull never --name $api --network $net -e "DATABASE_URL=$db" -e "JWT_ACCESS_SECRET=$jwt" -e RTC_PROVIDER=livekit-local -e LIVEKIT_CALL_ROOMS_EXPLICIT_ONLY=true -e ('LIVEKIT_URL=ws://{0}:7880' -f $lk) -e "LIVEKIT_API_KEY=$key" -e "LIVEKIT_API_SECRET=$secret" $image | Out-Null
   foreach($name in @('calls.service.js','safety.service.js','call-media-rtc.js','config.js')){dk cp (Join-Path $dist $name) ('{0}:/workspace/apps/api/dist/src/{1}' -f $api,$name)}
   dk start $api | Out-Null
   $ready=$false;for($i=0;$i -lt 50;$i++){docker exec $api node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" *> $null;if($LASTEXITCODE -eq 0){$ready=$true;break};Start-Sleep -Milliseconds 500};if(-not $ready){throw 'Fixture API not ready'}
   if($profile -eq 'strict'){ Get-Content -Raw -LiteralPath $script | docker exec -i -e QA_START_INDEX=20 -e QA_STRICT_AUTO_CREATE=1 -w /workspace/apps/api $api node --input-type=module }
   else{Get-Content -Raw -LiteralPath $script | docker exec -i -w /workspace/apps/api $api node --input-type=module}
   if($LASTEXITCODE -ne 0){throw "RTC fixture failed ($profile)"}
   dk rm -f $api $lk | Out-Null
 }
}finally{foreach($c in $resources){if((docker ps -a --filter "name=^/$c$" --format '{{.Names}}') -eq $c){docker rm -f $c | Out-Null}};docker network rm $net 2>$null | Out-Null;Write-Output 'Isolated fixture cleanup finished'}
