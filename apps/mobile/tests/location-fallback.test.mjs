import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countryFromDeviceRegion, resolveApproximateLocation, limited } from "../src/location-fallback.ts";

const blank={autoLocationEnabled:true,locationSource:null,locationCity:null,locationState:null,locationCountry:null,locationCountryCode:null,showLocation:false,manualLocationName:"My manual place"};
const profile=(source,code,city=null,state=null)=>({...blank,locationSource:source,locationCountryCode:code,locationCountry:code==="US"?"United States":"India",locationCity:city,locationState:state});
const operations=(gps, internet, country="IN")=>{
  const calls=[];
  return {calls,
    gps:async()=>{calls.push("gps");return gps instanceof Error ? Promise.reject(gps) : gps;},
    submit:async estimate=>{calls.push(estimate);return profile(estimate.source,estimate.countryCode,estimate.city??null,estimate.state??null);},
    internet:async()=>{calls.push("internet");return internet instanceof Error ? Promise.reject(internet) : internet;},
    estimatedCountry:()=>{calls.push("device-region");return country;}
  };
};

test("IANA unique timezone, overlapping timezone+region, and explicit ISO locale",()=>{
  assert.equal(countryFromDeviceRegion("Asia/Kolkata","US"),"IN");
  assert.equal(countryFromDeviceRegion("Asia/Calcutta",null),"IN");
  assert.equal(countryFromDeviceRegion("America/Phoenix","US"),"US");
  assert.equal(countryFromDeviceRegion("America/Phoenix","IN"),null);
  assert.equal(countryFromDeviceRegion("Europe/London","GB"),"GB");
  assert.equal(countryFromDeviceRegion("Europe/London",null),null);
  assert.equal(countryFromDeviceRegion("UTC","IN"),"IN");
  assert.equal(countryFromDeviceRegion("UTC","ZZ"),null);
  assert.equal(countryFromDeviceRegion("UTC","EU"),null);
  assert.equal(countryFromDeviceRegion("__proto__","US"),"US");
});
test("GPS city/state take priority without querying internet or device-region",async()=>{
  const gps={source:"DEVICE_GPS",city:"Phoenix",state:"Arizona",countryCode:"US"};
  const ops=operations(gps,blank);
  assert.deepEqual(await resolveApproximateLocation(blank,ops),profile("DEVICE_GPS","US","Phoenix","Arizona"));
  assert.deepEqual(ops.calls,["gps",gps]);
});
test("denied GPS falls back to existing trusted backend, with no fake public sharing",async()=>{
  const result=profile("IP_GEOLOCATION","US","Phoenix","Arizona");
  const ops=operations(null,result);
  assert.deepEqual(await resolveApproximateLocation(blank,ops),result);
  assert.deepEqual(ops.calls,["gps","internet"]);
  assert.equal(result.showLocation,false);assert.equal(result.manualLocationName,blank.manualLocationName);
});
test("GPS and network unavailable uses only ISO country estimate",async()=>{
  const ops=operations(new Error("denied"),new Error("timeout"));
  const p=await resolveApproximateLocation(blank,ops);
  assert.equal(p.locationSource,"DEVICE_REGION");
  assert.equal(p.locationCity,null);assert.equal(p.locationState,null);
  assert.deepEqual(ops.calls,["gps","internet","device-region",{source:"DEVICE_REGION",countryCode:"IN"}]);
});
test("existing trusted profile is not downgraded and no location requests occur when opted-out or backgrounded",async()=>{
  const saved=profile("DEVICE_GPS","US","Phoenix","Arizona");
  const ops=operations(null,new Error("offline"));
  assert.deepEqual(await resolveApproximateLocation(saved,ops),saved);
  assert.deepEqual(ops.calls,["gps","internet"]);
  const disabled=operations(null,blank);
  assert.equal((await resolveApproximateLocation({...blank,autoLocationEnabled:false},disabled)).autoLocationEnabled,false);
  assert.deepEqual(disabled.calls,[]);
  const inactive=operations(null,blank);inactive.active=()=>false;
  assert.deepEqual(await resolveApproximateLocation(blank,inactive),blank);assert.deepEqual(inactive.calls,[]);
});
test("existing opted-in country fallback refreshes on region change, invalid region never submits",async()=>{
  const old=profile("DEVICE_REGION","US");
  const ops=operations(null,old,"IN");
  assert.equal((await resolveApproximateLocation(old,ops)).locationCountryCode,"IN");
  const invalid=operations(null,blank,"ZZ");
  assert.deepEqual(await resolveApproximateLocation(blank,invalid),blank);
  assert.deepEqual(invalid.calls,["gps","internet","device-region"]);
});
test("timed out native phase settles, saved consent remains intact",async()=>{
  await assert.rejects(limited(()=>new Promise(()=>{}),10),/timed out/);
  assert.equal(await limited(async()=>42,100),42);
});
test("native boundary foreground-only, asks once on undetermined permission, serializes no coordinates",()=>{
  const native=readFileSync(new URL("../src/device-location.ts",import.meta.url),"utf8");
  const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
  const config=JSON.parse(readFileSync(new URL("../app.json",import.meta.url),"utf8"));
  const packageJson=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
  assert.match(native,/shouldRequestContextualPermission\(permission, explicitPermissionAction, active\(\)\)/);
  assert.match(native,/!attemptedPermission\.has\(accountId\)/);
  assert.match(native,/Location\.Accuracy\.Low/);
  assert.match(native,/Location\.reverseGeocodeAsync/);
  assert.doesNotMatch(native,/requestBackgroundPermissions|startLocationUpdatesAsync|SecureStore|AsyncStorage|console\.log/);
  const payload=native.match(/return \{\s*source: "DEVICE_GPS",[\s\S]*?\};/)?.[0];
  assert.ok(payload);assert.doesNotMatch(payload,/latitude|longitude|coordinates|position\.coords/);
  assert.match(app,/refreshForegroundApproximateLocation\(target, target\.user\)/);
  assert.match(app,/if \(state === "active"\) run\(\)/);
  assert.match(app,/!target\.user\.autoLocationEnabled/);
  assert.ok(packageJson.dependencies["expo-location"]);
  assert.ok(config.expo.android.permissions.includes("android.permission.ACCESS_COARSE_LOCATION"));
  assert.ok(!config.expo.android.permissions.includes("android.permission.ACCESS_BACKGROUND_LOCATION"));
});
