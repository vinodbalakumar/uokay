import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { JwtService } from '@nestjs/jwt';

const origin = new URL(process.env.API_ORIGIN ?? 'http://127.0.0.1:8080');
if (origin.protocol !== 'http:' || !new Set(['127.0.0.1', 'localhost', '[::1]']).has(origin.hostname)) {
  throw new Error('Spin HTTP smoke only allows a loopback API origin.');
}
if (!process.env.DATABASE_URL || !process.env.JWT_ACCESS_SECRET) {
  throw new Error('Set DATABASE_URL and JWT_ACCESS_SECRET for an isolated local test database.');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const nonce = randomUUID();
const idempotencyKey = `spin-http-${nonce}`;
const jwt = new JwtService({ secret: process.env.JWT_ACCESS_SECRET });
let userId;
try {
  const user = await prisma.user.create({
    data: {
      phoneE164: `+1555${nonce.replaceAll('-', '').slice(0, 7)}`,
      countryCode: '+1',
      nickname: 'Spin HTTP QA',
      acceptedTermsAt: new Date(),
    },
  });
  userId = user.id;
  const session = await prisma.refreshSession.create({
    data: { userId, tokenHash: `spin-qa-${randomUUID()}`, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  const token = jwt.sign({ sub: userId, sid: session.id, typ: 'user' }, { expiresIn: '15m' });
  const api = new URL('/api/v1/spin', origin);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const statusResponse = await fetch(api, { headers });
  const statusEnvelope = await statusResponse.json();
  assert.equal(statusResponse.status, 200, JSON.stringify(statusEnvelope.error));
  assert.equal(statusEnvelope.data.eligible, true);
  assert.ok(statusEnvelope.data.rewards.length > 0);

  const claimResponse = await fetch(new URL(`${api.pathname}/claim`, origin), {
    method: 'POST', headers, body: JSON.stringify({ idempotencyKey }),
  });
  const claimEnvelope = await claimResponse.json();
  assert.equal(claimResponse.status, 200, JSON.stringify(claimEnvelope.error));
  const claim = claimEnvelope.data;
  assert.ok(claim.claim);
  assert.ok(claim.rewards.some((reward) => reward.id === claim.claim.rewardId && reward.credits === claim.claim.credits));

  const replayResponse = await fetch(new URL(`${api.pathname}/claim`, origin), {
    method: 'POST', headers, body: JSON.stringify({ idempotencyKey }),
  });
  const replayEnvelope = await replayResponse.json();
  assert.equal(replayResponse.status, 200, JSON.stringify(replayEnvelope.error));
  assert.equal(replayEnvelope.data.claim.id, claim.claim.id);
  assert.equal(replayEnvelope.data.claim.credits, claim.claim.credits);
  assert.equal(replayEnvelope.data.claim.replayed, true);

  const history = (await (await fetch(new URL(`${api.pathname}/history`, origin), { headers })).json()).data;
  assert.equal(history.total, 1);
  assert.equal(history.items[0].id, claim.claim.id);
  const ledger = await prisma.ledgerEntry.findMany({ where: { userId } });
  assert.equal(ledger.length, claim.claim.credits > 0 ? 1 : 0);
  const balance = ledger.reduce((sum, entry) => sum + (entry.direction === 'CREDIT' ? entry.credits : -entry.credits), 0);
  assert.ok(balance >= 0);
  assert.equal(claim.balance, balance);
  console.log(JSON.stringify({ ok: true, statusHttp: 200, claimHttp: 200, replayHttp: 200, historyRows: history.total, credits: claim.claim.credits, ledgerRows: ledger.length, balance }));
} finally {
  if (userId) await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
}
