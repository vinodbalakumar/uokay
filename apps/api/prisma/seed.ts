import dotenv from "dotenv";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

if (process.env.NODE_ENV === "production") {
  throw new Error("Development seed data must never be applied in production.");
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to seed the local database.");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const now = new Date();
const seeds = [
  {
    phoneE164: "+910000000001",
    nickname: "Asha Demo",
    countryCode: "+91",
    dateOfBirth: new Date("1997-04-12T00:00:00.000Z"),
    bio: "Development seed profile for local discovery testing.",
    languages: ["Hindi", "English"],
    interests: ["music", "travel", "books"],
    callAvailability: "VIDEO" as const,
  },
  {
    phoneE164: "+910000000002",
    nickname: "Arjun Demo",
    countryCode: "+91",
    dateOfBirth: new Date("1994-09-23T00:00:00.000Z"),
    bio: "Development seed profile for local discovery testing.",
    languages: ["English", "Tamil"],
    interests: ["movies", "music", "food"],
    callAvailability: "AUDIO" as const,
  },
];

async function main(): Promise<void> {
  for (const seed of seeds) {
    await prisma.user.upsert({
      where: { phoneE164: seed.phoneE164 },
      update: {
        nickname: seed.nickname,
        bio: seed.bio,
        languages: seed.languages,
        interests: seed.interests,
        lastSeenAt: now,
        isDevelopmentSeed: true,
        status: "ACTIVE",
      },
      create: {
        ...seed,
        acceptedTermsAt: now,
        acceptedTermsVersion: "development-seed",
        isDevelopmentSeed: true,
        lastSeenAt: now,
      },
    });
  }
  console.log(`Seeded ${seeds.length} clearly marked development profiles.`);
}

main().finally(async () => prisma.$disconnect());
