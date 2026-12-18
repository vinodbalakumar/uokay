import { randomInt } from "node:crypto";
import type { AvatarGenderCategory, Prisma, UserGender } from "@prisma/client";

export function avatarCategoryForGender(gender: UserGender | null): AvatarGenderCategory {
  if (gender === "FEMALE") return "FEMALE";
  if (gender === "MALE") return "MALE";
  return "NEUTRAL";
}

/** Assigns a stable, active avatar matching the explicitly stored gender. */
export async function ensureDefaultAvatarAssignment(tx: Prisma.TransactionClient, userId: string): Promise<string | null> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      gender: true,
      defaultAvatarId: true,
      defaultAvatar: { select: { genderCategory: true, isActive: true } },
    },
  });
  if (!user) return null;

  const category = avatarCategoryForGender(user.gender);
  if (user.defaultAvatar?.isActive && user.defaultAvatar.genderCategory === category) return user.defaultAvatarId;

  const available = await tx.avatarMaster.findMany({
    where: { genderCategory: category, isActive: true },
    select: { id: true },
  });
  const selectedId = available.length ? available[randomInt(available.length)]!.id : null;
  if (selectedId === user.defaultAvatarId) return selectedId;

  const changed = await tx.user.updateMany({
    where: { id: userId, gender: user.gender, defaultAvatarId: user.defaultAvatarId },
    data: { defaultAvatarId: selectedId },
  });
  if (changed.count === 1) return selectedId;

  // A concurrent profile update won the assignment race. Return its persisted
  // value; never overwrite that newer choice with this request's random pick.
  const latest = await tx.user.findUnique({ where: { id: userId }, select: { defaultAvatarId: true } });
  return latest?.defaultAvatarId ?? null;
}
