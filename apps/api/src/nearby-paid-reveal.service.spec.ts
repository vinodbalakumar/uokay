import type { PrismaService } from "./prisma.service.js";
import { NearbyPaidRevealService } from "./nearby-paid-reveal.service.js";
const actor={sub:"viewer",sid:"session",typ:"user" as const};
describe("paid Nearby feature remains hard disabled",()=>{
  const absentDb={} as PrismaService;
  const service=new NearbyPaidRevealService(absentDb);
  it("returns explicit unavailable empty cards without reading public profiles/media or UCoins",async()=>{
    expect(await service.list(actor,25,{})).toEqual({status:"UNAVAILABLE",cards:[],canUnlock:false});
  });
  it("returns false independent consent status without DB",async()=>{
    expect(await service.consent(actor)).toMatchObject({available:false,enabled:false,noticeVersion:"1"});
  });
  it("does not store consent before verified private asset and provider proof",async()=>{
    await expect(service.grant(actor,{accepted:true,noticeVersion:"1",privateAssetId:"11111111-1111-4111-8111-111111111111"})).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_UNAVAILABLE"}});
  });
  it("refuses all reveals, without even lookup or spending",async()=>{
    await expect(service.reveal(actor,"A".repeat(43))).rejects.toMatchObject({response:{code:"NEARBY_REVEAL_UNAVAILABLE"}});
  });
});
