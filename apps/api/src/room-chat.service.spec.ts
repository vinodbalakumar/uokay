import { jest } from "@jest/globals";
import type { PrismaService } from "./prisma.service.js";
import { RoomChatService } from "./room-chat.service.js";
const userId = "d5192b92-d6d8-4f1b-a693-1fc13bb8b5a7";
const roomId = "796ea74f-c2b5-4847-9943-49f9883a8a77";
function fixture(member = true, blocked = false, recent = 0) {
  const create = jest.fn();
  const count = jest.fn(async (..._args:unknown[]) => recent);
  const findMany = jest.fn(async (..._args:unknown[]) => []);
  const db = {
    roomParticipant:{findFirst:async()=>member?{user:{id:userId},room:{participants:[{userId:"other"}]}}:null},
    userBlock:{findFirst:async()=>blocked?{id:"block"}:null},
    roomMessage:{create,count,findMany},
  };
  const service = new RoomChatService({...db,$transaction:async(fn:(tx:typeof db)=>Promise<unknown>)=>fn(db)} as unknown as PrismaService);
  return {service,create,count,findMany};
}
describe("room-scoped private chat",()=>{
  it("rejects nonmembers and blocked pairs without reading/writing messages",async()=>{
    for(const f of [fixture(false),fixture(true,true)]){
      await expect(f.service.list(userId,roomId)).rejects.toMatchObject({status:403});
      await expect(f.service.send(userId,roomId,"hello")).rejects.toMatchObject({status:403});
      expect(f.create).not.toHaveBeenCalled();expect(f.findMany).not.toHaveBeenCalled();
    }
  });
  it("filters deleted/non-active and historical blocked senders",async()=>{
    const f=fixture();
    await expect(f.service.list(userId,roomId)).resolves.toEqual([]);
    expect(f.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{roomId,sender:{status:"ACTIVE",blocksMade:{none:{blockedId:userId}},blocksReceived:{none:{blockerId:userId}}}}}));
  });
  it("bounds text and rate limits twenty messages/minute per sender per room",async()=>{
    const f=fixture(true,false,20);
    await expect(f.service.send(userId,roomId,"  ")).rejects.toMatchObject({status:400});
    await expect(f.service.send(userId,roomId,"x".repeat(1001))).rejects.toMatchObject({status:400});
    await expect(f.service.send(userId,roomId,"hello")).rejects.toMatchObject({status:429});
    expect(f.count).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({roomId,senderId:userId})}));
    expect(f.create).not.toHaveBeenCalled();
  });
});
