import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../src/prisma.service.js";
import { SpinService } from "../src/spin.service.js";
import { WalletService } from "../src/wallet.service.js";

const url = new URL(process.env.DATABASE_URL ?? "invalid:");
if (process.env.UOKAY_DISPOSABLE_QA_SPIN_DB !== "YES" || url.hostname !== "127.0.0.1"
  || !/^\/uokay_qa_spin_fixture_[a-f0-9]{10}$/.test(url.pathname)
  || process.env.NODE_ENV !== "development") {
  throw new Error("Disposable-only QA integration: explicit fixture opt-in, unique loopback fixture database and development required.");
}

const prisma = new PrismaService();
const spin = new SpinService(prisma);
const wallet = new WalletService(prisma);
const owner = "11111111-1111-4111-8111-111111111111";
const historical = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
let checks = 0;
function check(condition: unknown, message: string) { assert.ok(condition, message); checks++; }
async function reject(promise: Promise<unknown>, message: string) { await assert.rejects(promise, undefined, message); checks++; }

try {
  await prisma.$connect();
  const old = await prisma.spinAdGrant.findUniqueOrThrow({ where: { id: historical } });
  const prior = await prisma.user.findUniqueOrThrow({ where: { id: owner } });
  check(old.verifiedAt === null && old.providerEventId === null && prior.locationName === "Legacy location", "Historical unverified grant and location preserved");
  check(await prisma.ledgerEntry.count({ where: { userId: owner } }) === 1, "Historical ledger row preserved");
  const initial = await wallet.wallet(owner);
  check(initial.balance === 17 && initial.qaCoinPackages === undefined, "Default flags off, exact historical balance retained");
  check((await spin.status(owner)).rewardedAd?.available === false, "Ads disabled by default");
  await reject(spin.qaStatus(owner), "Test spin default disabled");
  await reject(wallet.simulateQaPurchase(owner, "qa100", "fixture-default-off"), "QA purchase default disabled");
  process.env.QA_COIN_PURCHASE_ENABLED = "true";
  process.env.QA_SPIN_SIMULATION_ENABLED = "true";
  process.env.SPIN_ADMOB_QA_ENABLED = "true";
  check((await wallet.wallet(owner)).qaCoinPackages?.length === 3, "Only explicit flags expose sample packages");
  await reject(wallet.simulateQaPurchase(other, "qa100", "fixture-other-denied"), "Non-allowlisted account denied");
  await reject(spin.qaStatus(other), "Other account QA spin denied");
  const purchaseKey = "fixture-purchase-replay-001";
  await Promise.all([wallet.simulateQaPurchase(owner, "qa100", purchaseKey), wallet.simulateQaPurchase(owner, "qa100", purchaseKey)]);
  check((await wallet.wallet(owner)).balance === 117, "Concurrent demo purchase replay changes balance exactly once");
  check(await prisma.ledgerEntry.count({ where: { userId: owner, reason: "QA_TEST_COIN_PURCHASE:qa100" } }) === 1, "One auditable purchase ledger entry");
  await reject(wallet.simulateQaPurchase(owner, "qa500", purchaseKey), "Replayed key with different package conflict");
  await wallet.simulateQaPurchase(owner, "qa500", "fixture-purchase-002");
  await wallet.simulateQaPurchase(owner, "qa1000", "fixture-purchase-003");
  await reject(wallet.simulateQaPurchase(owner, "qa100", "fixture-purchase-cap-004"), "Three package per day cap");
  const beforeQaSpins = await wallet.wallet(owner);
  const ledgerCount = await prisma.ledgerEntry.count({ where: { userId: owner } });
  check(beforeQaSpins.balance === 1617 && !beforeQaSpins.purchasable && !beforeQaSpins.hasCashValue, "Simulated packages only, wallet remains non-purchasable");
  // Simulate pre-existing retired cart history only in this disposable DB.
  await prisma.$executeRaw`INSERT INTO qa_spin_operations(id,user_id,kind,idempotency_key,detail,delta) VALUES (${randomUUID()}::uuid,${owner}::uuid,'CART_TEST','fixture-legacy-cart','retired',3)`;
  check((await spin.qaStatus(owner)).availableTestSpins === 0, "Legacy test-cart credit is not spendable");
  await reject(spin.claimQaSpin(owner, "fixture-empty-spin-001"), "No earned video spin before completion");
  await reject(spin.completeQaAd(owner, historical), "Historical grant cannot issue QA entitlement");
  for (let index = 0; index < 10; index++) {
    const attempt = await spin.startRewardedAd(owner, "android", "fixture-ad-attempt-" + index.toString().padStart(2, "0"));
    if (index === 0) {
      await reject(spin.completeQaAd(other, attempt.id), "Cross-owner assertion denied");
      await Promise.all([spin.completeQaAd(owner, attempt.id), spin.completeQaAd(owner, attempt.id)]);
    } else {
      await spin.completeQaAd(owner, attempt.id);
    }
    const ad = await prisma.spinAdGrant.findUniqueOrThrow({ where: { id: attempt.id } });
    check(ad.verifiedAt === null && ad.providerEventId === null && ad.expiresAt !== null, "Test observation never creates provider verification");
  }
  check((await spin.qaStatus(owner)).sampleViewsRemaining === 0 && (await spin.qaStatus(owner)).availableTestSpins === 10, "Ten earned video assertions; historical cart credits excluded");
  const [first, replay] = await Promise.all([spin.claimQaSpin(owner, "fixture-test-spin-001"), spin.claimQaSpin(owner, "fixture-test-spin-001")]);
  check(first.result !== undefined && first.result.id === replay.result?.id && JSON.stringify(first.result) === JSON.stringify(replay.result) && replay.availableTestSpins === 9, "Concurrent earned test spin consumes once and replays original result");
  const eleven = await spin.startRewardedAd(owner, "ios", "fixture-ad-eleventh");
  await reject(spin.completeQaAd(owner, eleven.id), "Eleventh sample assertion rejected");
  await spin.cancelRewardedAd(owner, eleven.id);
  check((await spin.status(owner)).rewardedAd?.spinsAvailable === 0, "No real verified ad entitlement");
  check(await prisma.spinClaim.count({ where: { userId: owner } }) === 0, "No ordinary spin claim from all QA test actions");
  check(await prisma.ledgerEntry.count({ where: { userId: owner } }) === ledgerCount && (await wallet.wallet(owner)).balance === beforeQaSpins.balance, "Test spins never affect ordinary credit ledger");
  await reject(prisma.qaSpinOperation.create({ data: { id: randomUUID(), userId: owner, kind: "AD_TEST", detail: "SDK_COMPLETED_UNVERIFIED", delta: 2, idempotencyKey: "fixture-invalid-delta" } }), "DB check rejects invalid delta");
  await reject(prisma.qaSpinOperation.create({ data: { id: randomUUID(), userId: owner, kind: "SPIN_TEST", detail: "A", delta: -1, idempotencyKey: "fixture-test-spin-001" } }), "DB unique replay index enforced");
  await reject(prisma.qaSpinOperation.create({ data: { id: randomUUID(), userId: randomUUID(), kind: "AD_TEST", detail: "PRIVATE_VIDEO_COMPLETED", delta: 1, idempotencyKey: "fixture-foreign-owner" } }), "DB FK enforced");
  process.env.QA_SPIN_SIMULATION_ENABLED = "false";
  process.env.QA_COIN_PURCHASE_ENABLED = "false";
  process.env.SPIN_ADMOB_QA_ENABLED = "false";
  await reject(spin.qaStatus(owner), "Operator disables test spin access");
  await reject(wallet.simulateQaPurchase(owner, "qa100", "fixture-disabled"), "Operator disables simulated checkout");
  check((await spin.status(owner)).rewardedAd?.available === false, "Operator disables sample ads");
  console.log(JSON.stringify({ ok: true, checks, simulatedOnly: true, providerVerified: false, nativePlayback: false }));
} finally {
  await prisma.$disconnect();
}
