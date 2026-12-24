import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { readFile } from "node:fs/promises";
import { Injectable, NotFoundException } from "@nestjs/common";
import { QA_SPIN_VIDEO_BYTES, QA_SPIN_VIDEO_CONTENT_TYPE, QA_SPIN_VIDEO_SHA256, type QaSpinVideoMetadata } from "@uokay/contracts";
import { eligibleQaDemoAccount, qaDemoEnabled } from "./qa-demo-eligibility.js";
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
