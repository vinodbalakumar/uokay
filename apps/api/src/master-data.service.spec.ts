import { describe, expect, it } from "@jest/globals";
import { MasterDataService } from "./master-data.service.js";

describe("MasterDataService", () => {
  it("returns active language catalog entries with aliases as string arrays", async () => {
    const prisma = {
      languageMaster: { findMany: async () => [{ id: "hi", code: "hi", englishName: "Hindi", nativeName: "हिन्दी", aliases: [{ alias: "Hindi language" }] }] },
    };
    const languages = await new MasterDataService(prisma as never).languages();
    expect(languages).toEqual([{ id: "hi", code: "hi", englishName: "Hindi", nativeName: "हिन्दी", aliases: ["Hindi language"] }]);
  });

  it("returns nested active interests and does not fabricate avatar entries", async () => {
    const prisma = {
      interestCategory: { findMany: async () => [{ id: "music", code: "music", displayName: "Music", interests: [{ id: "singing", code: "singing", displayName: "Singing", iconKey: "mic" }] }] },
      avatarMaster: { findMany: async () => [] },
    };
    const service = new MasterDataService(prisma as never);
    expect(await service.interests()).toEqual([{ id: "music", code: "music", displayName: "Music", interests: [{ id: "singing", code: "singing", displayName: "Singing", iconKey: "mic" }] }]);
    expect(await service.avatars()).toEqual([]);
  });
});
