import { BadRequestException, Body, Controller, Get, Header, NotFoundException, Param,
  ParseUUIDPipe, Post, StreamableFile, UseGuards } from "@nestjs/common";
import type { FeedCard, FeedPage, FeedQaSubmission } from "@uokay/contracts";
import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { PrismaService } from "./prisma.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

export function feedQaEnabled() {
  if (process.env.NODE_ENV !== "test" || process.env.FEED_QA !== "synthetic") return false;
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return url.protocol === "postgresql:" && url.hostname === "127.0.0.1"
      && url.pathname === "/feed_qa" && !url.search;
  } catch { return false; }
}

// Private, versioned 64x64 RGB fixtures. No input bytes, metadata or remote sources.
function fixture(id: string, asset: "qa-preview-v1" | "qa-sunset-v1") {
  const uint = (value: number) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(value);
    return bytes;
  };
  const chunk = (name: string, bytes: Buffer) => {
    const content = Buffer.concat([Buffer.from(name), bytes]);
    return Buffer.concat([uint(bytes.length), content, uint(crc32(content))]);
  };
  const tint = createHash("sha256").update(id).digest();
  const pixels: number[] = [];
  for (let y = 0; y < 64; y++) {
    pixels.push(0);
    for (let x = 0; x < 64; x++) {
      if (asset === "qa-preview-v1") pixels.push(140, 100 + y, 140);
      else if (y > 42) pixels.push(tint[x % 32]!, 65, 120);
      else if ((x - 32) ** 2 + (y - 31) ** 2 < 196) pixels.push(255, 230, 120);
      else pixels.push(240, 80 + y * 2, 110);
    }
  }
  const bytes = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.concat([uint(64), uint(64), Buffer.from([8, 2, 0, 0, 0])])),
    chunk("IDAT", deflateSync(Buffer.from(pixels))), chunk("IEND", Buffer.alloc(0)),
  ]);
  if (bytes.length > 16384) throw new BadRequestException();
  return new StreamableFile(bytes, { type: "image/png" });
}

@Controller("feed")
@UseGuards(UserAuthGuard)
export class FeedController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@CurrentUser() user: UserClaims): Promise<{ data: FeedPage }> {
    const rows = await this.db.$queryRaw<FeedCard[]>`
      SELECT * FROM feed_qa.visible(${user.sub}::uuid) LIMIT 100`;
    return data({ stories: rows.filter(p => p.kind === "STORY"), posts: rows.filter(p => p.kind !== "STORY") });
  }

  @Post()
  async submit(@CurrentUser() user: UserClaims, @Body() body: FeedQaSubmission) {
    if (body?.consent !== true || body.rights !== true || Object.keys(body).length !== 3
      || !["FREE", "PREMIUM", "STORY"].includes(body.kind)) throw new BadRequestException();
    const [post] = await this.db.$queryRaw<{ id: string }[]>`
      INSERT INTO feed_qa.posts(author,kind,rights,consent,full_asset,teaser)
      SELECT id,${body.kind},true,true,'qa-sunset-v1',${body.kind === "PREMIUM" ? "qa-preview-v1" : null}
      FROM feed_qa.adults WHERE id=${user.sub}::uuid AND creator RETURNING id`;
    if (!post) throw new NotFoundException();
    return data({ ...post, status: "pending" });
  }

  @Post(":id/report")
  async report(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.$executeRaw`
      INSERT INTO feed_qa.reports(post,reporter)
      SELECT id,${user.sub}::uuid FROM feed_qa.visible(${user.sub}::uuid)
      WHERE id=${id}::uuid ON CONFLICT DO NOTHING`;
    return data({ received: true });
  }

  @Post(":id/unlock")
  async unlock(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string) {
    const viewer = user.sub;
    return this.db.$transaction(async tx => {
      // Serialize all claims for this viewer before reading journal or entitlement.
      const accounts = await tx.$queryRaw<unknown[]>`
        SELECT viewer FROM feed_qa.accounts WHERE viewer=${viewer}::uuid FOR UPDATE`;
      if (!accounts.length) throw new NotFoundException();
      const [post] = await tx.$queryRaw<FeedCard[]>`
        SELECT * FROM feed_qa.visible(${viewer}::uuid)
        WHERE id=${id}::uuid AND kind='PREMIUM' AND "creatorId"<>${viewer}::uuid`;
      if (!post) throw new NotFoundException();
      if (post.locked) {
        const charged = await tx.$executeRaw`
          INSERT INTO feed_qa.entries(viewer,post,amount)
          SELECT viewer,${id}::uuid,-5 FROM feed_qa.accounts a WHERE viewer=${viewer}::uuid
          AND EXISTS (SELECT FROM feed_qa.visible(a.viewer) v WHERE v.id=${id}::uuid AND v.locked)
          AND opening+coalesce((SELECT sum(amount) FROM feed_qa.entries e WHERE e.viewer=a.viewer),0)>=5`;
        if (!charged) throw new BadRequestException("Insufficient synthetic UCoins");
      }
      return data({ ...post, locked: false });
    }, { isolationLevel: "ReadCommitted" });
  }

  @Get(":id/:part")
  @Header("Cache-Control", "private, no-store")
  async media(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string,
    @Param("part") part: string) {
    const [post] = await this.db.$queryRaw<FeedCard[]>`
      SELECT * FROM feed_qa.visible(${user.sub}::uuid) WHERE id=${id}::uuid`;
    if (post && part === "preview" && post.kind === "PREMIUM") return fixture(post.id, "qa-preview-v1");
    if (post && part === "full" && !post.locked) return fixture(post.id, "qa-sunset-v1");
    throw new NotFoundException();
  }
}
