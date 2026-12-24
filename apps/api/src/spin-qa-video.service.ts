import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { readFile } from "node:fs/promises";
import { Injectable, NotFoundException } from "@nestjs/common";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_CONTENT_TYPE, QA_SPIN_VIDEO_SHA256, type QaSpinVideoMetadata } from "@uokay/contracts";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
import { Prisma } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { recordQaAdMediaRequest } from "./qa-ad-analytics.js";

export type QaSpinVideoByteRange = { start: number; end: number };
const privateVideoUnavailable = () => new NotFoundException({ code: "QA_VIDEO_UNAVAILABLE", message: "This video is unavailable." });

export function parseQaSpinVideoRange(header: string | undefined, size = QA_SPIN_VIDEO_BYTES): QaSpinVideoByteRange | null {
  if (!header) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    return { start: Math.max(0, size - suffixLength), end: size - 1 };
  }
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start >= size || requestedEnd < start) return null;
  return { start, end: Math.min(size - 1, requestedEnd) };
}

@Injectable()
export class SpinQaVideoService {
  constructor(private readonly prisma: PrismaService) {}

  async metadata(userId: string): Promise<QaSpinVideoMetadata> {
    await this.verifiedBytes(userId);
    return { sha256: QA_SPIN_VIDEO_SHA256, bytes: QA_SPIN_VIDEO_BYTES, contentType: QA_SPIN_VIDEO_CONTENT_TYPE };
  }

  async readRange(userId: string, rangeHeader?: string, ifRange?: string, attemptId?: unknown) {
    const bytes = await this.verifiedBytes(userId);
    const etag = `"${QA_SPIN_VIDEO_SHA256}"`;
    const range = ifRange && ifRange !== etag ? undefined : rangeHeader;
    const selected = parseQaSpinVideoRange(range);
    if (!selected) return null;
    await recordQaAdMediaRequest(this.prisma, userId, attemptId);
    return { bytes: bytes.subarray(selected.start, selected.end + 1), range: selected, etag, isPartial: Boolean(range) };
  }

  // Full-file fallback for iOS AVPlayer, which cannot reliably carry the
  // refresh-aware bearer across native media requests. No media is served here
  // without an active, authenticated, owner-bound QA playback grant.
  async download(userId: string, attemptId: unknown): Promise<Buffer> {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED") || typeof attemptId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(attemptId)) throw privateVideoUnavailable();
    await this.assertOpenDownloadGrant(userId, attemptId);
    const bytes = await this.verifiedBytes(userId);
    // Recheck expiry/ownership after reading the approved file.
    await this.assertOpenDownloadGrant(userId, attemptId);
    await recordQaAdMediaRequest(this.prisma, userId, attemptId);
    return bytes;
  }

  private async assertOpenDownloadGrant(userId: string, attemptId: string) {
    const [grant] = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id FROM spin_ad_grants WHERE id=${attemptId}::uuid AND user_id=${userId}::uuid
        AND idempotency_key LIKE 'qa-video:%' AND ad_unit IS NULL AND verified_at IS NULL
        AND provider_event_id IS NULL AND granted_at<=now() AND expires_at>now()`);
    if (!grant) throw privateVideoUnavailable();
  }

  private async verifiedBytes(userId: string): Promise<Buffer> {
    if (!qaDemoEnabled("QA_SPIN_SIMULATION_ENABLED")) throw privateVideoUnavailable();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phoneE164: true, qaTestAccount: true, status: true, acceptedTermsAt: true, acceptedPrivacyAt: true },
    });
    if (!eligibleQaDemoAccount(user)) throw privateVideoUnavailable();

    const configuredPath = process.env.SPIN_QA_VIDEO_PATH?.trim();
    if (!configuredPath || !isAbsolute(configuredPath)) throw privateVideoUnavailable();
    let bytes: Buffer;
    try { bytes = await readFile(configuredPath); } catch { throw privateVideoUnavailable(); }
    if (bytes.byteLength !== QA_SPIN_VIDEO_BYTES) throw privateVideoUnavailable();
    const sha256 = createHash("sha256").update(bytes).digest("hex").toUpperCase();
    if (sha256 !== QA_SPIN_VIDEO_SHA256) throw privateVideoUnavailable();
    return bytes;
  }
}
