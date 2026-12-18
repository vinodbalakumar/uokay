import { Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";

@Injectable()
export class MasterDataService {
  constructor(private readonly prisma: PrismaService) {}

  async languages() {
    const rows = await this.prisma.languageMaster.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { englishName: "asc" }],
      include: { aliases: { select: { alias: true }, orderBy: { alias: "asc" } } },
    });
    return rows.map(({ aliases, ...language }) => ({ ...language, aliases: aliases.map(({ alias }) => alias) }));
  }

  async interests() {
    const categories = await this.prisma.interestCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { displayName: "asc" }],
      include: {
        interests: {
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { displayName: "asc" }],
          select: { id: true, code: true, displayName: true, iconKey: true },
        },
      },
    });
    return categories.map(({ id, code, displayName, interests }) => ({ id, code, displayName, interests }));
  }

  async avatars() {
    return this.prisma.avatarMaster.findMany({
      where: { isActive: true },
      orderBy: [{ genderCategory: "asc" }, { sortOrder: "asc" }, { displayName: "asc" }],
      select: { id: true, avatarCode: true, genderCategory: true, assetKey: true, displayName: true },
    });
  }
}
