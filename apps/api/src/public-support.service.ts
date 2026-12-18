import { createHmac } from "node:crypto";
import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { PublicRequestStatus, Prisma } from "@prisma/client";
import { configuration } from "./config.js";
import { PrismaService } from "./prisma.service.js";

const maxRequestsPerHour = 5;

@Injectable()
export class PublicSupportService {
  constructor(private readonly prisma: PrismaService) {}

  async createContact(input: { name: string; email: string; subject: string; message: string }, remoteAddress: string) {
    const ipHash = this.hashAddress(remoteAddress);
    const record = await this.createWithinLimit(ipHash, (tx) => tx.contactInquiry.create({ data: {
      ...input,
      email: input.email.trim().toLowerCase(),
      ipHash,
    }, select: { id: true, createdAt: true } }));
    return { received: true, reference: record.id, receivedAt: record.createdAt.toISOString() };
  }

  async createDeletionRequest(input: { name: string; email: string; accountPhoneE164?: string; message?: string }, remoteAddress: string) {
    const ipHash = this.hashAddress(remoteAddress);
    const record = await this.createWithinLimit(ipHash, (tx) => tx.accountDeletionRequest.create({ data: {
      ...input,
      email: input.email.trim().toLowerCase(),
      accountPhoneE164: input.accountPhoneE164 || null,
      message: input.message?.trim() || null,
      ipHash,
    }, select: { id: true, createdAt: true } }));
    return { received: true, reference: record.id, receivedAt: record.createdAt.toISOString() };
  }

  async listContacts(page: number, limit: number, status?: PublicRequestStatus) {
    const skip = (page - 1) * limit;
    const where = status ? { status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.contactInquiry.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: limit, select: { id: true, name: true, email: true, subject: true, message: true, status: true, createdAt: true, updatedAt: true } }),
      this.prisma.contactInquiry.count({ where }),
    ]);
    return { items: items.map(toAdminView), page, pageSize: limit, total };
  }

  async listDeletionRequests(page: number, limit: number, status?: PublicRequestStatus) {
    const skip = (page - 1) * limit;
    const where = status ? { status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.accountDeletionRequest.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: limit, select: { id: true, name: true, email: true, accountPhoneE164: true, message: true, status: true, createdAt: true, updatedAt: true } }),
      this.prisma.accountDeletionRequest.count({ where }),
    ]);
    return { items: items.map(toAdminView), page, pageSize: limit, total };
  }

  async updateContactStatus(id: string, status: PublicRequestStatus) {
    return this.prisma.contactInquiry.update({ where: { id }, data: { status }, select: { id: true, status: true, updatedAt: true } });
  }

  async updateDeletionStatus(id: string, status: PublicRequestStatus) {
    return this.prisma.accountDeletionRequest.update({ where: { id }, data: { status }, select: { id: true, status: true, updatedAt: true } });
  }

  private hashAddress(address: string) {
    return createHmac("sha256", configuration.accessSecret).update(address || "unknown").digest("hex");
  }

  private async createWithinLimit<T>(ipHash: string, create: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const since = new Date(Date.now() - 60 * 60 * 1000);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [contacts, deletions] = await Promise.all([
          tx.contactInquiry.count({ where: { ipHash, createdAt: { gt: since } } }),
          tx.accountDeletionRequest.count({ where: { ipHash, createdAt: { gt: since } } }),
        ]);
        if (contacts + deletions >= maxRequestsPerHour) throw rateLimited();
        return create(tx);
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isPrismaSerializationError(error)) {
        throw rateLimited();
      }
      throw error;
    }
  }
}

function rateLimited() {
  return new HttpException({ code: "PUBLIC_INTAKE_RATE_LIMITED", message: "Too many requests. Please try again later." }, HttpStatus.TOO_MANY_REQUESTS);
}

function toAdminView<T extends { createdAt: Date; updatedAt: Date }>(item: T) {
  return { ...item, createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString() };
}

function isPrismaSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
