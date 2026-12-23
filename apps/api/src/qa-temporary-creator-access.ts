const MAX_ASSIGNMENT_MS = 7 * 24 * 60 * 60 * 1000;

export type TemporaryCreatorAssignment = {
  userId: string | null;
  startsAt: string | null;
  expiresAt: string | null;
};

/** A short-lived creator capability for an exact QA-marked account. It never writes user roles. */
export function isActiveTemporaryQaCreatorAccess(input: {
  assignment: TemporaryCreatorAssignment;
  userId: string;
  qaTestAccount: boolean;
  qaCredentialAllowlisted: boolean;
  nodeEnv: string;
  now?: Date;
}): boolean {
  if (input.nodeEnv === "production" || input.qaTestAccount !== true || input.qaCredentialAllowlisted !== true || input.userId !== input.assignment.userId) return false;
  if (!input.assignment.startsAt || !input.assignment.expiresAt) return false;
  const startsAt = Date.parse(input.assignment.startsAt);
  const expiresAt = Date.parse(input.assignment.expiresAt);
  const now = input.now?.getTime() ?? Date.now();
  if (!Number.isFinite(startsAt) || !Number.isFinite(expiresAt)) return false;
  return startsAt <= now && now < expiresAt && expiresAt > startsAt && expiresAt - startsAt <= MAX_ASSIGNMENT_MS;
}
