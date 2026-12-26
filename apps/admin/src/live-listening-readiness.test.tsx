import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { getAdminLiveListeningReadiness, type AdminLiveListeningReadiness } from "./api";
import { LiveListeningReadinessPanel } from "./AdminSettingsSection";

const readiness:AdminLiveListeningReadiness = {
  available:false,canOffer:false,canListen:false,listening:false,recording:false,
  scope:"ACTIVE_ONE_TO_ONE_SAFETY_CASE",mediaScope:"AUDIO_ONLY",
  canPublishAudio:false,canPublishVideo:false,canPublishData:false,canSubscribeVideo:false,
  requiresBothConsents:true,requiresVisibleIndicator:true,requiresImmediateRevocation:true,
  noticeVersion:"1",purpose:"Allow the assigned safety administrator to listen to audio in this specific call.",consentWindowSeconds:120
};
const response=(value:unknown)=>new Response(JSON.stringify({data:value}),{status:200,headers:{"Content-Type":"application/json"}});
afterEach(()=>vi.unstubAllGlobals());
describe("listen-only safety audit readiness",()=>{
  it("only reads authenticated readiness from the global endpoint with no caching",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(response(readiness));vi.stubGlobal("fetch",fetchMock);
    await expect(getAdminLiveListeningReadiness("fixture-admin")).resolves.toEqual(readiness);
    const [url,init]=fetchMock.mock.calls[0] as [string,RequestInit];
    expect(url).toBe("http://localhost:8080/api/v1/admin/calls/listen-audit/readiness");
    expect(init.method).toBeUndefined();
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer fixture-admin");
  });
  it.each([{available:true},{canOffer:true},{canListen:true},{recording:true},{canSubscribeVideo:true},{requiresBothConsents:false},{requiresVisibleIndicator:false},{requiresImmediateRevocation:false}])("fails closed when API does not confirm safe read-only status: %o",async unsafe=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(response({...readiness,...unsafe})));
    await expect(getAdminLiveListeningReadiness("fixture-admin")).rejects.toMatchObject({status:502});
  });
  it("renders no action or enrollment status; explains paired consent and withdrawal",()=>{
    const html=renderToStaticMarkup(<LiveListeningReadinessPanel status={readiness} error={false}/>);
    expect(html).toContain("Unavailable");expect(html).toContain("No audio access");
    expect(html).toContain("Both people must independently agree");expect(html).toContain("immediately disconnect");
    expect(html).toContain("120 seconds");expect(html).not.toContain("<button");expect(html).not.toContain("<audio");expect(html).not.toContain("<video");
  });
  it("continues to fail closed without a readiness response",()=>{
    const html=renderToStaticMarkup(<LiveListeningReadinessPanel status={null} error={true}/>);
    expect(html).toContain("Readiness could not be confirmed");expect(html).not.toContain("<button");
  });
});
