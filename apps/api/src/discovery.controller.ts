import { BadRequestException, Controller, Get, Header, Query, UseGuards } from "@nestjs/common";
import type { NearbyDiscoveryResponse, UserProfile } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { data } from "./http.js";
import { DiscoveryService } from "./discovery.service.js";
import { parseDiscoveryFilters, parseDiscoveryLimit, parseDiscoveryOffset } from "./discovery-query.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("discovery")
@UseGuards(UserAuthGuard)
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get("premium-status")
  @Header("Cache-Control","private, no-store")
  async premiumStatus(@CurrentUser() user:UserClaims){return data(await this.discovery.premiumStatus(user.sub));}

  @Get("smart-match")
  @Header("Cache-Control","private, no-store")
  async smartMatch(@CurrentUser() user:UserClaims,@Query("limit") limit?:string){return data(await this.discovery.smartMatch(user.sub,parseDiscoveryLimit(limit)));}

  @Get("boosted")
  @Header("Cache-Control","private, no-store")
  async boosted(@CurrentUser() user:UserClaims,@Query("limit") limit?:string){return data(await this.discovery.boostedDiscovery(user.sub,parseDiscoveryLimit(limit)));}

  @Get("nearby")
  async nearby(
    @CurrentUser() user: UserClaims,
    @Query("limit") limit?: string,
    @Query("languages") languages?: string | string[],
    @Query("topics") topics?: string | string[],
    @Query("offset") rawOffset?: string,
  ): Promise<{ data: NearbyDiscoveryResponse }> {
    const filters = parseDiscoveryFilters({ languages, topics });
    const pageSize = parseDiscoveryLimit(limit);
    const offset = parseDiscoveryOffset(rawOffset);
    return data(await this.discovery.nearby(user.sub, pageSize, offset, filters));
  }

  @Get("recommended")
  async recommended(
    @CurrentUser() user: UserClaims,
    @Query("limit") limit?: string,
    @Query("languages") languages?: string | string[],
    @Query("topics") topics?: string | string[],
    @Query("availability") availability?: string,
    @Query("offset") rawOffset?: string,
  ): Promise<{ data: UserProfile[] }> {
    if (availability !== undefined && availability !== "offline") {
      throw new BadRequestException({ code: "DISCOVERY_AVAILABILITY_INVALID", message: "Availability must be offline when provided." });
    }
    const filters = parseDiscoveryFilters({ languages, topics });
    const pageSize = parseDiscoveryLimit(limit);
    const offset = parseDiscoveryOffset(rawOffset);
    if (availability === "offline") {
      const windowSize = offset + pageSize;
      const available = await this.discovery.recommended(user.sub, windowSize, filters);
      if (available.length > 0) return data([]);
      const offline = await this.discovery.offlineFallback(user.sub, windowSize, filters);
      return data(offline.slice(offset, windowSize));
    }
    return data(await this.discovery.discoverable(user.sub, pageSize, filters, offset));
  }
}
