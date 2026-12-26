import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import type { ChatMessage, ConversationSummary, FriendRequestView, FriendsOverview, PaginatedResponse } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { CreateConversationDto, CreateFriendRequestDto, SendChatMessageDto } from "./dto.js";
import { data } from "./http.js";
import { SocialService } from "./social.service.js";
import { UserAuthGuard } from "./user-auth.guard.js";

@Controller("friends")
@UseGuards(UserAuthGuard)
export class FriendsController {
  constructor(private readonly social: SocialService) {}

  @Get()
  async overview(@CurrentUser() user: UserClaims): Promise<{ data: FriendsOverview }> {
    return data(await this.social.friends(user.sub));
  }

  @Get("follow-summary")
  @Header("Cache-Control","private, no-store")
  async followSummary(@CurrentUser() user:UserClaims){return data(await this.social.followSummary(user.sub));}

  @Get("follow-list")
  @Header("Cache-Control","private, no-store")
  async followList(@CurrentUser() user:UserClaims,@Query("direction") direction?:string,@Query("page") rawPage?:string,@Query("limit") rawLimit?:string){
    if(direction!=="following"&&direction!=="followers")throw new BadRequestException({code:"FOLLOW_DIRECTION_INVALID",message:"Choose following or followers."});
    return data(await this.social.followList(user.sub,direction,clampInt(rawPage,1,1000,1),clampInt(rawLimit,1,50,25)));
  }

  @Get("following/:id")
  async followStatus(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string) {return data(await this.social.followStatus(user.sub,id));}
  @Post("following/:id")
  async followMember(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string) {return data(await this.social.followMember(user.sub,id));}
  @Delete("following/:id")
  async unfollowMember(@CurrentUser() user:UserClaims,@Param("id",ParseUUIDPipe) id:string) {return data(await this.social.unfollowMember(user.sub,id));}

  @Post("requests")
  @HttpCode(HttpStatus.CREATED)
  async request(@CurrentUser() user: UserClaims, @Body() body: CreateFriendRequestDto): Promise<{ data: FriendRequestView }> {
    return data(await this.social.createFriendRequest(user.sub, body.userId));
  }

  @Post("requests/:id/accept")
  @HttpCode(HttpStatus.OK)
  async accept(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: FriendRequestView }> {
    return data(await this.social.acceptFriendRequest(user.sub, id));
  }

  @Delete("requests/:id")
  @HttpCode(HttpStatus.OK)
  async remove(@CurrentUser() user: UserClaims, @Param("id", ParseUUIDPipe) id: string): Promise<{ data: { removed: true } }> {
    return data(await this.social.removeFriendRequest(user.sub, id));
  }
}

@Controller("conversations")
@UseGuards(UserAuthGuard)
export class ConversationsController {
  constructor(private readonly social: SocialService) {}

  @Get()
  async list(@CurrentUser() user: UserClaims): Promise<{ data: ConversationSummary[] }> {
    return data(await this.social.conversations(user.sub));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: UserClaims, @Body() body: CreateConversationDto): Promise<{ data: ConversationSummary }> {
    return data(await this.social.createConversation(user.sub, body.participantId));
  }

  @Get(":id/messages")
  async messages(
    @CurrentUser() user: UserClaims,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("page") rawPage?: string,
    @Query("limit") rawLimit?: string,
  ): Promise<{ data: PaginatedResponse<ChatMessage> }> {
    const page = clampInt(rawPage, 1, 1_000_000, 1);
    const pageSize = clampInt(rawLimit, 1, 100, 30);
    return data(await this.social.messages(user.sub, id, page, pageSize));
  }

  @Post(":id/messages")
  @HttpCode(HttpStatus.CREATED)
  async send(
    @CurrentUser() user: UserClaims,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: SendChatMessageDto,
  ): Promise<{ data: ChatMessage }> {
    return data(await this.social.sendMessage(user.sub, id, body.body));
  }
}

function clampInt(value: string | undefined, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}
