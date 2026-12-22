export type WheelReward = { id?: string; credits: number; weightBasisPoints: number };

export function getWheelTargetRotation(rewards: readonly WheelReward[], rewardId: string | null | undefined, credits: number): number | null {
  const safe = rewards.filter((reward) => Number.isFinite(reward.credits) && reward.credits >= 0
    && Number.isInteger(reward.weightBasisPoints) && reward.weightBasisPoints > 0);
  if (!safe.length) return null;
  const selected = rewardId ? safe.findIndex((reward) => reward.id === rewardId)
    : safe.findIndex((reward) => reward.credits === credits);
  if (selected < 0) return null;
  const total = safe.reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
  const preceding = safe.slice(0, selected).reduce((sum, reward) => sum + reward.weightBasisPoints, 0);
  const centerDegrees = (preceding + safe[selected].weightBasisPoints / 2) / total * 360;
  return (360 - centerDegrees % 360) % 360;
}
