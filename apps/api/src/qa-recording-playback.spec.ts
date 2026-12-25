import { jest } from "@jest/globals";
import { issueQaRecordingPlayback, issueVerifiedQaRecordingPlayback } from "./qa-recording-playback.js";
const now = new Date("2026-12-25T12:00:00Z");
const valid = () => ({
  admin:{id:"admin",role:"ADMIN"},
  artifact:{ id:"a", objectKey:"qa-audio/00000000-0000-4000-8000-000000000001.ogg", state:"COMPLETE" as const, expiresAt:new Date(now.getTime()+120_000), audioOnlyVerified:true, privateStorageVerified:true },
  now,
});
const fixture = () => ({
  audit: jest.fn(async (..._args:unknown[])=>{}),
  signPrivateRead: jest.fn(async (..._args:unknown[])=>"https://private.example/ogg?temporary_signature=mock"),
});
describe("QA recording playback security boundary", ()=>{
  it("runtime denies playback, including ADMIN, before verified storage readiness",async()=>{
    const f=fixture();
    await expect(issueQaRecordingPlayback(valid(),f)).rejects.toThrow("unavailable");
    expect(f.audit).not.toHaveBeenCalled(); expect(f.signPrivateRead).not.toHaveBeenCalled();
  });
  it("denies non-admin, missing storage or media proof, deleted/expired and path injection",async()=>{
    const f=fixture(); const a=valid();
    for(const input of [
      {...a,admin:{id:"support",role:"SUPPORT"}},
      {...a,artifact:{...a.artifact,state:"DELETED" as const}},
      {...a,artifact:{...a.artifact,expiresAt:now}},
      {...a,artifact:{...a.artifact,privateStorageVerified:false}},
      {...a,artifact:{...a.artifact,audioOnlyVerified:false}},
      {...a,artifact:{...a.artifact,objectKey:"../outside.ogg"}},
    ]) await expect(issueVerifiedQaRecordingPlayback(input,f)).rejects.toThrow("unavailable");
    expect(f.audit).not.toHaveBeenCalled(); expect(f.signPrivateRead).not.toHaveBeenCalled();
  });
  it("audits BEFORE signing for at most sixty seconds and never outlives retention",async()=>{
    const f=fixture(); const input=valid(); input.artifact.expiresAt=new Date(now.getTime()+12_000);
    await expect(issueVerifiedQaRecordingPlayback(input,f)).resolves.toMatchObject({expiresIn:12});
    expect(f.audit).toHaveBeenCalledWith({adminId:"admin",artifactId:"a",action:"QA_RECORDING_PLAYBACK_REQUEST"});
    expect(f.signPrivateRead).toHaveBeenCalledWith(input.artifact.objectKey,12);
    expect(f.audit.mock.invocationCallOrder[0]).toBeLessThan(f.signPrivateRead.mock.invocationCallOrder[0]!);
  });
  it("fails closed if audit fails or storage returns unsigned or insecure URL",async()=>{
    const f=fixture(); f.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    await expect(issueVerifiedQaRecordingPlayback(valid(),f)).rejects.toThrow("audit unavailable");
    expect(f.signPrivateRead).not.toHaveBeenCalled();
    f.signPrivateRead.mockResolvedValueOnce("https://public.example/ordinary.ogg");
    await expect(issueVerifiedQaRecordingPlayback(valid(),f)).rejects.toThrow("unavailable");
  });
});
