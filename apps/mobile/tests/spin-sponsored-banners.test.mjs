import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { configuredQaSponsoredBanners } from "../../api/src/spin-sponsored-policy.ts";
import { uniqueSpinSponsoredBanners } from "../../../packages/contracts/src/index.ts";

const now=Date.parse("2026-12-24T12:00:00Z");
const fixture={ placement:"ABOVE_VIDEO", campaignId:"fixture-only", advertiser:"Synthetic QA only", headline:"Fixture headline", description:"Not a real advertiser.", approved:true, active:true, startsAt:"2026-12-24T11:00:00Z", expiresAt:"2026-12-24T13:00:00Z" };
const config = (...rows) => configuredQaSponsoredBanners(JSON.stringify(rows),now);
test("no configuration, disabled/unauthorized/inactive, future and expired campaigns hide", () => {
  assert.deepEqual(configuredQaSponsoredBanners(undefined,now),[]);
  assert.deepEqual(configuredQaSponsoredBanners("bad",now),[]);
  for (const change of [{approved:false},{active:false},{startsAt:"2027-01-01"},{expiresAt:"2026-12-23"},{startsAt:"invalid"},{startsAt:"2026-12-23"},{expiresAt:"invalid"},{expiresAt:"2026-12-25"}]) assert.deepEqual(config({...fixture,...change}),[]);
});
test("two explicit authorized placements return only safe text fields, never internal metadata", () => {
  const rows=config(fixture,{...fixture,placement:"BELOW_VIDEO"});
  assert.equal(rows.length,2);
  assert.equal(rows[0].advertiser,fixture.advertiser);
  assert.equal("approved" in rows[0],false);
  assert.equal("startsAt" in rows[0],false);
  assert.deepEqual(uniqueSpinSponsoredBanners(rows,now),rows);
  assert.deepEqual(uniqueSpinSponsoredBanners(rows,Date.parse(fixture.expiresAt)),[]);
});
test("duplicate slot, bad identity/unknown placement/oversized or control text fail closed", () => {
  assert.deepEqual(config(fixture,fixture),[]);
  for (const change of [{placement:"OTHER"},{campaignId:"../bad"},{advertiser:"x".repeat(65)},{headline:""},{description:"abc\nxyz"}]) assert.deepEqual(config({...fixture,...change}),[]);
});
test("controller remains private and eligible-account gated, UI has no fallback or action", () => {
  const controller=readFileSync(new URL("../../api/src/spin-sponsored.controller.ts",import.meta.url),"utf8");
  const ui=readFileSync(new URL("../src/SpinSponsoredBanner.tsx",import.meta.url),"utf8");
  assert.match(controller,/@UseGuards\(UserAuthGuard\)/);
  assert.match(controller,/qaDemoEnabled\("QA_SPIN_SIMULATION_ENABLED"\)/);
  assert.match(controller,/qaDemoEnabled\("QA_SPIN_SPONSORED_BANNERS_ENABLED"\)/);
  assert.match(controller,/eligibleQaDemoAccount\(account\)/);
  assert.match(controller,/private, no-store/);
  assert.match(ui,/if \(!banner\) return null/);
  assert.match(ui,/Sponsored · QA only/);
  assert.match(ui,/loaded.userId !== session.user.id/);
  assert.doesNotMatch(ui,/Linking\.|Pressable|WebView|Image\b|trackImpression|createCharge/);
});

test("exact placements flank Watch Video and remain independent of the reward button", () => {
  const spin=readFileSync(new URL("../src/SpinWinScreen.tsx",import.meta.url),"utf8");
  const top=spin.indexOf('banner.placement === "ABOVE_VIDEO"');
  const video=spin.indexOf('<View style={styles.adCard}>');
  const watch=spin.indexOf('>Watch Video</Text>',video);
  const bottom=spin.indexOf('banner.placement === "BELOW_VIDEO"');
  const after=spin.indexOf('Refresh video availability',bottom);
  assert.ok(top >= 0 && top < video && video < watch && watch < bottom && bottom < after);
  assert.match(spin,/const sponsoredBanners = useSpinSponsoredBanners\(session\)/);
  assert.equal((spin.match(/<SpinSponsoredBannerCard\b/g) ?? []).length,2);
});
