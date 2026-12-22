import type { Prisma } from "@prisma/client";

type LocationTimestamps = { id: string; locationDetectedAt?: Date | null; locationUpdatedAt?: Date | null };

/**
 * Prisma 7 PostgreSQL's adapter can decode TIMESTAMPTZ in a non-UTC DB
 * session as wall time. Read only the two location timestamps as epochs.
 * The caller already loaded its own record; no extra location lookup occurs.
 */
export async function withUtcLocationTimestamps<T extends LocationTimestamps>(
  prisma: Pick<Prisma.TransactionClient, "$queryRaw">,
  user: T,
): Promise<T> {
  if (!user.locationDetectedAt && !user.locationUpdatedAt) return user;
  try {
    const rows = await prisma.$queryRaw<Array<{ detected: bigint | null; updated: bigint | null }>>`
      SELECT (extract(epoch FROM "locationDetectedAt") * 1000)::bigint AS detected,
             (extract(epoch FROM "locationUpdatedAt") * 1000)::bigint AS updated
      FROM "users" WHERE id = ${user.id}::uuid
    `;
    const value = rows[0];
    return { ...user, locationDetectedAt: epochDate(value?.detected), locationUpdatedAt: epochDate(value?.updated) };
  } catch {
    // Optional locality metadata must never break authentication/profile.
    // On failure omit timestamps rather than emit a possibly time-shifted value.
    return { ...user, locationDetectedAt: null, locationUpdatedAt: null };
  }
}

function epochDate(value?: bigint | null): Date | null {
  if (value === null || value === undefined) return null;
  const date = new Date(Number(value));
  return Number.isFinite(date.getTime()) ? date : null;
}
