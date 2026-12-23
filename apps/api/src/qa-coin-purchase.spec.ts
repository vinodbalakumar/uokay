import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { WalletService } from "./wallet.service.js";
import type { PrismaService } from "./prisma.service.js";
import { eligibleQaDemoAccount } from "./qa-demo-eligibility.js";

const userId = "11111111-1111-4111-8111-111111111111";
const enrolled = { qaTestAccount: true, status: "ACTIVE", acceptedTermsAt: new Date(), acceptedPrivacyAt: new Date(), phoneE164: "+16786971680" };
type Entry = { userId: string; direction: "CREDIT"; credits: number; reason: string; referenceId: string; id?: string; createdAt?: Date };
function fixture(account = enrolled) {
  const entries: Entry[] = [];
  const tx = {
    $queryRaw: async () => [],
    user: { findUnique: async () => account, findFirst: async () => ({ id: userId }) },
    demoCreditGrant: { findUnique: async () => null },
    ledgerEntry: {
      findFirst: async ({ where }: { where: { referenceId: string } }) => entries.find(entry => entry.referenceId === where.referenceId) ?? null,
      count: async () => entries.length,
      create: async ({ data }: { data: Entry }) => { entries.push({ ...data, id: String(entries.length), createdAt: new Date() }); },
      aggregate: async ({ where }: { where: { direction: string } }) => ({ _sum: { credits: where.direction === "CREDIT" ? entries.reduce((sum, entry) => sum + entry.credits, 0) : 0 } }),
      findMany: async () => entries,
    },
  };
  let queue = Promise.resolve();
  const prisma = { ...tx, $transaction: <T>(action: (transaction: typeof tx) => Promise<T>) => {
    const work = queue.then(() => action(tx)); queue = work.then(() => undefined, () => undefined); return work;
  } };
  return { entries, service: new WalletService(prisma as unknown as PrismaService) };
}
const previous = { nodeEnv: process.env.NODE_ENV, flag: process.env.QA_COIN_PURCHASE_ENABLED };
beforeEach(() => { process.env.NODE_ENV = "development"; process.env.QA_COIN_PURCHASE_ENABLED = "true"; });
afterEach(() => {
  if (previous.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.nodeEnv;
  if (previous.flag === undefined) delete process.env.QA_COIN_PURCHASE_ENABLED; else process.env.QA_COIN_PURCHASE_ENABLED = previous.flag;
});

describe("private QA test coin packages", () => {
  it("fails closed for production, disabled flag, non-allowlisted and unapproved accounts", async () => {
    const { service } = fixture();
    process.env.NODE_ENV = "production";
    expect((await service.wallet(userId)).qaCoinPackages).toBeUndefined();
    await expect(service.simulateQaPurchase(userId, "qa100", "qa-key-00001")).rejects.toMatchObject({ response: { code: "QA_PURCHASE_DISABLED" } });
    process.env.NODE_ENV = "development";
    delete process.env.QA_COIN_PURCHASE_ENABLED;
    await expect(service.simulateQaPurchase(userId, "qa100", "qa-key-00001")).rejects.toMatchObject({ response: { code: "QA_PURCHASE_DISABLED" } });
    process.env.QA_COIN_PURCHASE_ENABLED = "true";
    const other = fixture({ ...enrolled, phoneE164: "+15550001680" });
    expect((await other.service.wallet(userId)).qaCoinPackages).toBeUndefined();
    await expect(other.service.simulateQaPurchase(userId, "qa100", "qa-key-00001")).rejects.toMatchObject({ response: { code: "QA_PURCHASE_DISABLED" } });
    expect(eligibleQaDemoAccount({ ...enrolled, qaTestAccount: false })).toBe(false);
    expect(eligibleQaDemoAccount({ ...enrolled, acceptedTermsAt: null })).toBe(false);
  });
  it("lists sample prices only and atomically replays the same test package once", async () => {
    const { service, entries } = fixture();
    expect((await service.wallet(userId)).qaCoinPackages).toHaveLength(3);
    await Promise.all([service.simulateQaPurchase(userId, "qa100", "qa-key-00001"), service.simulateQaPurchase(userId, "qa100", "qa-key-00001")]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ credits: 100, direction: "CREDIT", reason: "QA_TEST_COIN_PURCHASE:qa100" });
    expect(await service.wallet(userId)).toMatchObject({ balance: 100, purchasable: false, hasCashValue: false, redeemable: false });
    await expect(service.simulateQaPurchase(userId, "qa500", "qa-key-00001")).rejects.toMatchObject({ response: { code: "QA_PURCHASE_CONFLICT" } });
  });
  it("uses the server catalog and bounds purchases", async () => {
    const { service, entries } = fixture();
    await expect(service.simulateQaPurchase(userId, "fake", "qa-key-00001")).rejects.toMatchObject({ response: { code: "QA_PACKAGE_UNKNOWN" } });
    for (const id of ["qa100", "qa500", "qa1000"]) await service.simulateQaPurchase(userId, id, "qa-key-" + id);
    expect(entries.reduce((total, entry) => total + entry.credits, 0)).toBe(1600);
    await expect(service.simulateQaPurchase(userId, "qa100", "qa-key-fourth")).rejects.toMatchObject({ response: { code: "QA_PURCHASE_LIMIT" } });
  });
});
