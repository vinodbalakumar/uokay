import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { AppModule } from "../dist/src/app.module.js";
import { feedQaEnabled } from "../dist/src/feed.controller.js";
import { PrismaService } from "../dist/src/prisma.service.js";
import { configuration } from "../dist/src/config.js";
import { ApiExceptionFilter } from "../dist/src/http.js";

assert(feedQaEnabled(), "Requires isolated loopback feed_qa test database");
process.env.NODE_ENV = "production";
assert.equal(feedQaEnabled(), false);
process.env.NODE_ENV = "test";
delete process.env.FEED_QA;
assert.equal(feedQaEnabled(), false);
process.env.FEED_QA = "synthetic";
const app = await NestFactory.create(AppModule, { logger: ["error"], abortOnError: false });
app.setGlobalPrefix("api/v1");
app.useGlobalFilters(new ApiExceptionFilter());
const db = app.get(PrismaService);
const jwt = new JwtService({ secret: configuration.accessSecret });
async function actor() {
  const user = await db.user.create({ data: {
    phoneE164: "+0" + Date.now() + Math.floor(Math.random()*10),
    countryCode: "IN", qaTestAccount: true, dateOfBirth: new Date("1995-01-01"),
    ageSelfConfirmedAt: new Date(), acceptedTermsAt: new Date(), locationName: "SECRET_LOCATION",
  } });
  const session = await db.refreshSession.create({ data: { userId: user.id, tokenHash: randomUUID() } });
  return { id: user.id, token: jwt.sign({ typ: "user", sub: user.id, sid: session.id }, { expiresIn: 300 }) };
}
try {
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl() + "/api/v1/feed";
  const author = await actor(), buyer = await actor(), other = await actor();
  async function request(who, path = "", body, expected = body ? 201 : 200) {
    const res = await fetch(url + path, {
      method: body ? "POST" : "GET", body: JSON.stringify(body),
      headers: { authorization: "Bearer " + who.token, "content-type": "application/json" },
    });
    assert.equal(res.status, expected, path + " status " + res.status);
    if (res.headers.get("content-type").startsWith("image/")) {
      assert.match(res.headers.get("cache-control"), /no-store/);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.equal(bytes.subarray(0,8).toString("hex"), "89504e470d0a1a0a");
      assert(bytes.length < 16384);
      return bytes;
    }
    const text = await res.text();
    assert.doesNotMatch(text, /SECRET_LOCATION|latitude|longitude|qa-sunset|phoneE164|asset|base64/i);
    return JSON.parse(text).data;
  }
  const submission = { kind: "PREMIUM", rights: true, consent: true };
  const submit = async kind => (await request(author, "", { ...submission, kind })).id;
  const review = (id, part, decision = "safe") =>
    db.$executeRaw`SELECT feed_qa.review(${id}::uuid,${part},${decision})`;
  const full = (id, code = 404, who = buyer) => request(who, "/" + id + "/full", undefined, code);
  const claim = (id, code = 201) => request(buyer, "/" + id + "/unlock", { price: 0 }, code);
  await request({}, "", undefined, 401);
  await request(author, "", submission, 404);
  await db.creatorApplication.create({ data: { userId: author.id, displayName: "QA", introduction: "test", status: "APPROVED" } });
  for (const change of [{ rights:false }, { consent:false }, { media:"file" }, { kind:"unknown" }])
    await request(author, "", { ...submission, ...change }, 400);
  for (const decision of ["nudity","sexual","exploitation"]) {
    const rejected = await submit("PREMIUM");
    await review(rejected, "full", decision);
    await review(rejected, "teaser");
    await full(rejected);
  }
  const refused = await submit("PREMIUM");
  await review(refused,"full");
  await review(refused,"teaser","sexual");
  await request(buyer, "/" + refused + "/preview", undefined, 404);
  await full(refused);
  await db.user.update({ where:{id:author.id}, data:{dateOfBirth:new Date()} });
  await request(author, "", submission, 404);
  await db.user.update({ where:{id:author.id}, data:{dateOfBirth:new Date("1995-01-01")} });
  const id = await submit("PREMIUM");
  await db.$executeRaw`INSERT INTO feed_qa.accounts VALUES (${buyer.id}::uuid,5)`;
  await claim(id,404);
  await review(id, "full");
  await request(buyer, "/" + id + "/preview", undefined, 404);
  await review(id, "teaser");
  const card = (await request(buyer)).posts.find(p => p.id === id);
  assert.deepEqual(card, { id, kind:"PREMIUM", creatorId:author.id, priceUCoins:5, locked:true });
  const preview = await request(buyer, "/" + id + "/preview");
  await full(id);
  const claims = await Promise.all(Array.from({length:8}, () => claim(id)));
  assert(claims.every(c => !c.locked && c.priceUCoins === 5));
  const journal = () => db.$queryRaw`SELECT amount FROM feed_qa.entries WHERE viewer=${buyer.id}::uuid ORDER BY amount`;
  assert.deepEqual(await journal(), [{ amount:-5 }]);
  const unlocked = await full(id,200);
  assert(!preview.equals(unlocked));
  await full(id,404,other);
  const second = await submit("PREMIUM");
  await review(second,"teaser");
  await review(second,"full");
  await claim(second,400);
  await full(second);
  for (const [from,to] of [[author,buyer],[buyer,author]]) {
    const block = await db.userBlock.create({ data:{ blockerId:from.id, blockedId:to.id } });
    await full(id);
    await claim(id,404);
    await db.userBlock.delete({ where:{ id:block.id } });
  }
  for (const patch of [{ qaTestAccount:false }, { dateOfBirth:new Date() }]) {
    await db.user.update({ where:{id:buyer.id}, data:patch });
    await full(id);
    await db.user.update({ where:{id:buyer.id}, data:{qaTestAccount:true,dateOfBirth:new Date("1995-01-01")} });
  }
  for (let i=0;i<2;i++) await db.$executeRaw`SELECT feed_qa.refund(${buyer.id}::uuid,${id}::uuid)`;
  assert.deepEqual(await journal(), [{amount:-5},{amount:5}]);
  await full(id);
  await claim(id,404);
  await claim(second);
  await request(buyer, "/" + second + "/report", {});
  await full(second);
  await full(second,404,other);
  const story = await submit("STORY"), free = await submit("FREE");
  for (const item of [story,free]) {
    await review(item,"full");
    assert(!(await full(item,200)).equals(unlocked));
    await claim(item,404);
  }
  assert((await request(buyer)).stories.some(p => p.id === story && p.priceUCoins === 0));
  await db.$executeRaw`UPDATE feed_qa.posts SET published=now()-interval '24 hours' WHERE id=${story}::uuid`;
  await full(story);
  await db.creatorApplication.update({ where:{userId:author.id}, data:{status:"WITHDRAWN"} });
  await full(free);
  console.log("Feed QA HTTP passed including eight concurrent claims and one debit");
} finally {
  await app.close();
}
