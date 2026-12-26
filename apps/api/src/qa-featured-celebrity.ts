import type { Prisma } from "@prisma/client";
import type { CreatorDiscoveryProfile } from "@uokay/contracts";
import { configuration } from "./config.js";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
import { getQaOtpAdminTarget } from "./qa-otp-admin-authorization.js";
import { readQaOtpCredentials } from "./qa-otp-credentials.js";
import { calculateAge, publicCreatorCountryCode, toUserProfile } from "./users.js";

type BoundAccount = {
  id: string;
  phoneE164: string;
  qaTestAccount: boolean;
  status: string;
  acceptedTermsAt: Date | null;
  acceptedPrivacyAt: Date | null;
  dateOfBirth: Date | null;
  isDevelopmentSeed: boolean;
  celebrityApproved: boolean;
};

const featuredPhones = ["1680", "1681"].flatMap(suffix => {
  const target = getQaOtpAdminTarget(suffix);
  return target ? [target.phoneE164] : [];
});

export function qaFeaturedEnabled() {
  return configuration.nodeEnv === "development" && qaDemoEnabled("QA_FEATURED_CELEBRITY_ENABLED")
    && !!configuration.qaOtpCredentialsFile && !!configuration.qaOtpOwnerAdminId;
}

async function credentialSnapshot() {
  try {
    return await readQaOtpCredentials(configuration.qaOtpCredentialsFile);
  } catch {
    return [];
  }
}

function bound(account: BoundAccount, credentials: Awaited<ReturnType<typeof credentialSnapshot>>) {
  return eligibleQaDemoAccount(account) && !account.isDevelopmentSeed
    && !!account.dateOfBirth && calculateAge(account.dateOfBirth) >= 18
    && credentials.some(row => row.enrollment !== true && row.userId === account.id && row.phoneE164 === account.phoneE164);
}

export async function qaFeaturedTarget(account: BoundAccount, adminId: string) {
  return qaFeaturedEnabled() && adminId === configuration.qaOtpOwnerAdminId
    && !account.celebrityApproved && featuredPhones.some(phone => account.phoneE164 === phone)
    && bound(account, await credentialSnapshot());
}

type DiscoveryDb = Pick<Prisma.TransactionClient, "user" | "userBlock" | "creatorFollow">;

export async function getQaFeaturedCelebrities(db: DiscoveryDb, viewerId: string): Promise<CreatorDiscoveryProfile[]> {
  if (!qaFeaturedEnabled()) return [];
  const credentials = await credentialSnapshot();
  if (!credentials.length) return [];
  const viewer = await db.user.findUnique({ where: { id: viewerId } });
  if (!viewer || !bound(viewer, credentials)) return [];

  const featured: CreatorDiscoveryProfile[] = [];
  for (const phoneE164 of featuredPhones) {
    const target = await db.user.findUnique({
      where: { phoneE164 },
      include: {
        defaultAvatar: true,
        initiatedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
        receivedCalls: { where: { status: { in: ["QUEUED", "RINGING", "ACTIVE"] } }, select: { id: true } },
      },
    });
    if (!target || target.phoneE164 !== phoneE164 || target.id === viewerId || target.featuredCelebrityQa !== true
      || target.celebrityApproved || !bound(target, credentials)) continue;
    if (await db.userBlock.findFirst({
      where: { OR: [{ blockerId: viewerId, blockedId: target.id }, { blockerId: target.id, blockedId: viewerId }] },
      select: { id: true },
    })) continue;
    const follow = await db.creatorFollow.findUnique({
      where: { followerId_creatorId: { followerId: viewerId, creatorId: target.id } },
      select: { followerId: true },
    });
    featured.push({
      ...toUserProfile(target),
      publicCountryCode: publicCreatorCountryCode(target),
      featuredCelebrity: true,
      followUnavailable: true,
      displayName: target.nickname,
      isFollowing: !!follow,
      liveRoom: null,
    });
  }
  return featured;
}

// Only the ordinary discovery path can supply a verified live room or host assignment.
export function mergeFeaturedProfiles(
  profiles: CreatorDiscoveryProfile[], featured: CreatorDiscoveryProfile[], excluded: ReadonlySet<string>, limit: number,
): CreatorDiscoveryProfile[] {
  const ordered = new Map<string, CreatorDiscoveryProfile>();
  for (const candidate of featured) {
    if (excluded.has(candidate.id)) continue;
    const existing = profiles.find(profile => profile.id === candidate.id);
    ordered.set(candidate.id, existing ? { ...existing, featuredCelebrity: true } : candidate);
  }
  for (const profile of profiles) {
    if (!excluded.has(profile.id) && !ordered.has(profile.id)) ordered.set(profile.id, profile);
  }
  return [...ordered.values()].slice(0, limit);
}
