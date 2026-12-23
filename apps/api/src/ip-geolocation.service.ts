import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { open, type CityResponse, type Reader } from "maxmind";
import { PrismaService } from "./prisma.service.js";
import { configuration } from "./config.js";
import { isPublicIp } from "./trusted-client-ip.js";
import { canReplaceDetectedLocation } from "./location-detection.js";

type LocationResult = {
  city: string | null;
  state: string | null;
  country: string | null;
  countryCode: string | null;
};

const ATTEMPT_COOLDOWN_MS = 15 * 60 * 1000;
const LOOKUP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LOOKUP_CACHE_ENTRIES = 2_048;

@Injectable()
export class IpGeolocationService implements OnModuleInit {
  private readonly logger = new Logger(IpGeolocationService.name);
  private readonly processKey = randomBytes(32);
  private readonly attempts = new Map<string, { digest: string; at: number }>();
  private readonly cache = new Map<string, { expiresAt: number; value: LocationResult | null }>();
  private readonly inFlight = new Map<string, Promise<LocationResult | null>>();
  private reader: Reader<CityResponse> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    if (!configuration.ipGeolocationEnabled) return;
    const configuredPath = configuration.geoLite2CityDbPath;
    if (!configuredPath) {
      this.logger.warn("IP geolocation is enabled but GEOLITE2_CITY_DB_PATH is not configured; lookups are unavailable.");
      return;
    }
    const path = resolve(process.cwd(), configuredPath);
    if (!existsSync(path)) {
      this.logger.warn("GeoLite2 City database is missing; location lookup will remain unavailable until it is installed.");
      return;
    }
    try {
      this.reader = await open<CityResponse>(path);
      this.logger.log(`${configuration.ipGeolocationProvider === "dbip" ? "DB-IP City Lite" : "GeoLite2 City"} database loaded for optional IP location lookup.`);
    } catch {
      this.logger.warn("GeoLite2 City database could not be opened; location lookup is unavailable.");
    }
  }

  detectForOnlineProfile(userId: string, clientIp: string | null, autoEnabled: boolean): void {
    if (!autoEnabled || !clientIp) return;
    // Presence/profile requests are frequent. Do not make the profile response
    // wait for GeoLite or the database; the next profile/discovery refresh will
    // carry the saved locality if this best-effort task succeeds.
    void this.detect(userId, clientIp).catch(() => undefined);
  }

  detectForLoginProfile(userId: string, clientIp: string): void {
    // Sign-in is complete; a lookup outage must not delay or fail it.
    // Login may reuse the cached locality, but refreshes the detection timestamp.
    void this.detect(userId, clientIp, true).catch(() => undefined);
  }

  async refreshForUser(userId: string, clientIp: string | null): Promise<void> {
    if (!clientIp) return;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { autoLocationEnabled: true },
    });
    if (!user?.autoLocationEnabled) return;
    // A transient lookup/write error must not undo saved consent or hide the
    // currently stored profile from an owner explicitly refreshing it.
    await this.detect(userId, clientIp).catch(() => undefined);
  }

  private async detect(userId: string, clientIp: string, fromLogin = false): Promise<void> {
    if (!configuration.ipGeolocationEnabled || !this.reader || !isPublicIp(clientIp)) return;
    // Never hand an address to the local geolocation reader for an account
    // that has not opted in (or has explicitly chosen a manual location).
    const consent = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { autoLocationEnabled: true },
    });
    if (!consent?.autoLocationEnabled) return;
    const digest = this.digest(clientIp);
    const now = Date.now();
    const previous = this.attempts.get(userId);
    if (!fromLogin && previous?.digest === digest && now - previous.at < ATTEMPT_COOLDOWN_MS) return;
    this.attempts.set(userId, { digest, at: now });

    const result = await this.lookup(digest, clientIp);
    if (!result || (!result.city && !result.state && !result.country)) return;
    // Restrict UTC to this transaction: do not alter other database sessions.
    // Both the TIMESTAMPTZ read/CAS and write must use the same UTC instant.
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC' `;
      const existing = await tx.user.findUnique({
        where: { id: userId },
        select: {
          autoLocationEnabled: true,
          locationName: true,
          locationSource: true,
          locationUpdatedAt: true,
          locationCity: true,
          locationState: true,
          locationCountry: true,
          locationCountryCode: true,
          locationIsApproximate: true,
        },
      });
      if (!existing?.autoLocationEnabled || !canReplaceDetectedLocation(existing, {
        locationCity: result.city, locationState: result.state, locationCountry: result.country,
        locationCountryCode: result.countryCode, locationSource: "IP_GEOLOCATION", locationIsApproximate: true,
      })) return;

      const changed = existing.locationCity !== result.city
        || existing.locationState !== result.state
        || existing.locationCountry !== result.country
        || existing.locationCountryCode !== result.countryCode
        || existing.locationSource !== "IP_GEOLOCATION";
      const detectedAt = new Date(now);
      await tx.user.updateMany({
        where: {
          id: userId,
          status: "ACTIVE",
          autoLocationEnabled: true,
          locationUpdatedAt: existing.locationUpdatedAt,
          OR: [{ locationDetectedAt: null }, { locationDetectedAt: { lte: detectedAt } }],
        },
        data: {
          locationCity: result.city,
          locationState: result.state,
          locationCountry: result.country,
          locationCountryCode: result.countryCode,
          locationSource: "IP_GEOLOCATION",
          locationIsApproximate: true,
          locationDetectedAt: detectedAt,
          ...(changed ? { locationUpdatedAt: detectedAt } : {}),
        },
      });
    });
  }

  private async lookup(digest: string, ip: string): Promise<LocationResult | null> {
    const cached = this.cache.get(digest);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (cached) this.cache.delete(digest);
    const existing = this.inFlight.get(digest);
    if (existing) return existing;

    const operation = Promise.resolve().then(() => this.reader?.get(ip) ?? null).then((record) => mapCityRecord(record));
    this.inFlight.set(digest, operation);
    try {
      const value = await operation;
      if (this.cache.size >= MAX_LOOKUP_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      this.cache.set(digest, { expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS, value });
      return value;
    } catch {
      // A missing/corrupt record is not an authentication or presence failure.
      this.cache.set(digest, { expiresAt: Date.now() + 60_000, value: null });
      return null;
    } finally {
      this.inFlight.delete(digest);
    }
  }

  private digest(ip: string): string {
    // Retain only a process-keyed digest for in-memory deduplication. Never
    // persist or log the public IP address.
    return createHmac("sha256", this.processKey).update(ip).digest("hex");
  }
}

export function mapCityRecord(record: CityResponse | null | undefined): LocationResult | null {
  if (!record) return null;
  const city = cleanName(record.city?.names?.en);
  const state = cleanName(record.subdivisions?.[0]?.names?.en);
  const country = cleanName(record.country?.names?.en ?? record.registered_country?.names?.en);
  const countryCode = cleanCountryCode(record.country?.iso_code ?? record.registered_country?.iso_code);
  if (!city && !state && !country) return null;
  return { city, state, country, countryCode };
}

function cleanName(value: string | undefined): string | null {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 150) : null;
}

function cleanCountryCode(value: string | undefined): string | null {
  return value && /^[A-Z]{2}$/.test(value) ? value : null;
}
