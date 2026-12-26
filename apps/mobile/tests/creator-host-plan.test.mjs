import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const form=readFileSync(new URL("../src/CreatorApplication.tsx",import.meta.url),"utf8");
const app=readFileSync(new URL("../App.tsx",import.meta.url),"utf8");
test("host application stays on Profile and sends separate real plan fields",()=>{
 assert.match(form,/label="Host name"/);
 assert.match(form,/label="Planned live room title"/);
 assert.match(form,/label="Room subject \/ purpose"/);
 assert.match(form,/plannedRoomLanguage:plannedLanguage,plannedRoomInterestIds:interestIds/);
 assert.match(form,/getLanguageCatalogue\(session\)/);
 assert.match(form,/getInterestCatalogue\(session\)/);
 assert.match(form,/toggleRadioInterest\(current,item.id,topics\)/);
 assert.match(form,/!planReady/);
 assert.doesNotMatch(form,/createLiveRoom\(/);
 const group=app.slice(app.indexOf("const roomsPage ="),app.indexOf("const flirtRoomsPage ="));
 assert.doesNotMatch(group,/CreatorApplicationPanel|Apply to host/);
});
