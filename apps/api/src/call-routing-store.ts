import type { Prisma } from "@prisma/client";
import type { CallRoutingChoice } from "./call-routing-policy.js";

export async function readCallRouting(db: Pick<Prisma.TransactionClient, "$queryRaw">, lock = false): Promise<CallRoutingChoice> {
  const rows = lock
    ? await db.$queryRaw<Array<{ route: string }>>`SELECT "route" FROM "call_routing_policy" WHERE "id" = 1 FOR UPDATE`
    : await db.$queryRaw<Array<{ route: string }>>`SELECT "route" FROM "call_routing_policy" WHERE "id" = 1`;
  if (rows.length !== 1 || (rows[0]?.route !== "LIVEKIT" && rows[0]?.route !== "P2P")) throw new Error("Call routing policy unavailable");
  return rows[0].route;
}

export async function writeCallRouting(db: Pick<Prisma.TransactionClient, "$executeRaw">, route: CallRoutingChoice) {
  const count = await db.$executeRaw`UPDATE "call_routing_policy" SET "route" = ${route}, "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 1`;
  if (count !== 1) throw new Error("Call routing policy unavailable");
}
