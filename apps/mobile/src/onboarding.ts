import type { AuthenticatedUserProfile } from "@uokay/contracts";

export function initialNickname(value: string | null | undefined): string {
  return value?.trim().toLocaleLowerCase() === "new member" ? "" : value ?? "";
}

export function needsProfileOnboarding(user: Pick<AuthenticatedUserProfile, "fullName" | "nickname" | "dateOfBirth" | "bio" | "languages" | "interests" | "gender" | "discoveryPreference" | "onboardingCompleted">): boolean {
  if (user.onboardingCompleted) return false;
  const nickname = user.nickname.trim();
  // Older locally persisted sessions predate this flag and DOB field. If their
  // profile is already complete, a temporary status API outage must not send
  // them back through onboarding.
  if (user.onboardingCompleted === undefined && user.gender && user.discoveryPreference && user.fullName?.trim() &&
    nickname.length >= 2 && nickname.toLocaleLowerCase() !== "new member" && user.bio?.trim() && user.languages.length > 0 && user.interests.length >= 3) return false;
  return !user.dateOfBirth || !user.gender || !user.discoveryPreference || !user.fullName?.trim() || nickname.length < 2 || nickname.toLocaleLowerCase() === "new member" ||
    !user.bio?.trim() || user.languages.length === 0 || user.interests.length < 3;
}
