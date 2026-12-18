import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";
import { calculateAge } from "./users.js";
import { ensureDefaultAvatarAssignment } from "./avatar-assignment.js";
import { assignNickname, isDefaultNickname } from "./nickname-assignment.js";

export interface OnboardingStatus {
  onboardingStep: number;
  onboardingCompleted: boolean;
}

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async status(userId: string): Promise<OnboardingStatus> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        onboardingStep: true, onboardingCompleted: true, dateOfBirth: true, gender: true, discoveryPreference: true,
        languages: true, interests: true, fullName: true, nickname: true, bio: true,
      },
    });
    if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account not found." });
    if (user.onboardingCompleted) return { onboardingStep: 7, onboardingCompleted: true };
    const firstMissingStep = !user.gender ? 1
      : !user.discoveryPreference ? 2
        : user.languages.length < 1 ? 3
          : user.interests.length < 3 ? 4
            : !user.dateOfBirth || !user.fullName?.trim() || user.nickname.trim().length < 2 || user.nickname.trim().toLocaleLowerCase() === "new member" || !user.bio?.trim() ? 5
            : Math.max(6, Math.min(user.onboardingStep, 6));
    // Expose a derived step, so upgrades resume at the first missing requirement
    // rather than making existing members repeat information they already saved.
    if (firstMissingStep !== user.onboardingStep) {
      await this.prisma.user.update({ where: { id: userId }, data: { onboardingStep: firstMissingStep } });
    }
    return { onboardingStep: firstMissingStep, onboardingCompleted: false };
  }

  async saveProgress(userId: string, step: number): Promise<OnboardingStatus> {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { onboardingStep: step }, select: { onboardingStep: true, onboardingCompleted: true } });
    return user;
  }

  async saveDateOfBirth(userId: string, value: string): Promise<{ saved: true }> {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getTime() >= Date.now()) {
      throw new BadRequestException({ code: "DATE_OF_BIRTH_INVALID", message: "Enter a valid date of birth." });
    }
    if (calculateAge(date) < 18) throw new BadRequestException({ code: "AGE_REQUIREMENT_NOT_MET", message: "UOkay is available only to adults aged 18 or older." });
    await this.prisma.user.update({ where: { id: userId }, data: { dateOfBirth: date } });
    return { saved: true };
  }

  async complete(userId: string): Promise<OnboardingStatus> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { dateOfBirth: true, gender: true, discoveryPreference: true, fullName: true, nickname: true, bio: true, languages: true, interests: true },
      });
      if (!user) throw new NotFoundException({ code: "USER_NOT_FOUND", message: "Account not found." });
      if (!user.dateOfBirth || calculateAge(user.dateOfBirth) < 18) throw new BadRequestException({ code: "AGE_REQUIREMENT_NOT_MET", message: "This account is not eligible to use UOkay." });
      if (!user.gender) throw new BadRequestException({ code: "GENDER_REQUIRED", message: "Complete the required profile details before continuing." });
      if (!user.discoveryPreference) throw new BadRequestException({ code: "DISCOVERY_PREFERENCE_REQUIRED", message: "Choose who you would like to meet before continuing." });
      if (!user.fullName?.trim() || (!user.nickname.trim() && !user.gender) || !user.bio?.trim()) {
        throw new BadRequestException({ code: "PROFILE_INCOMPLETE", message: "Complete the required profile details before continuing." });
      }
      if (user.languages.length < 1) throw new BadRequestException({ code: "LANGUAGE_REQUIRED", message: "Choose at least one language before continuing." });
      if (user.interests.length < 3) throw new BadRequestException({ code: "INTERESTS_REQUIRED", message: "Choose at least three interests before continuing." });
      await ensureDefaultAvatarAssignment(tx, userId);
      return tx.user.update({
        where: { id: userId },
        data: { onboardingCompleted: true, onboardingStep: 7, ...(isDefaultNickname(user.nickname) ? { nickname: assignNickname(user.gender) } : {}) },
        select: { onboardingStep: true, onboardingCompleted: true },
      });
    });
  }
}
