export type WheelReward = { id?: string; credits: number; weightBasisPoints: number; sortOrder?: number };

export function orderedWheelRewards<T extends WheelReward>(rewards: readonly T[]): T[] {
  return rewards.filter((reward) => Number.isFinite(reward.credits) && reward.credits >= 0
    && Number.isInteger(reward.weightBasisPoints) && reward.weightBasisPoints > 0)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

// Equal visual segments. The actual odds are disclosed in Prizes & Rules,
// and selection remains exclusively server-authoritative.
export function getWheelTargetRotation(rewards: readonly WheelReward[], rewardId: string | null | undefined, credits: number): number | null {
  const safe = orderedWheelRewards(rewards);
  if (!safe.length) return null;
  const selected = rewardId ? safe.findIndex((reward) => reward.id === rewardId)
    : safe.findIndex((reward) => reward.credits === credits);
  if (selected < 0) return null;
  const centerDegrees = (selected + 0.5) * 360 / safe.length;
  return (360 - centerDegrees % 360) % 360;
}

export function nextWheelRotation(current: number, offset: number, rotations = 5): number {
  const normalized = ((current % 360) + 360) % 360;
  return current + rotations * 360 + ((offset - normalized + 360) % 360);
}
