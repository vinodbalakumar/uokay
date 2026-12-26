import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import type { LiveRoomDetail, LiveRoomSummary, RoomMessage, RoomSpeakerRequest, RoomTriviaGame, RoomTriviaHistoryItem } from "@uokay/contracts";
import { CurrentUser, type UserClaims } from "./current-user.decorator.js";
import { UserAuthGuard } from "./user-auth.guard.js";
import { CreateRoomDto, JoinRoomDto, ListRoomsQueryDto, UpdateRoomDto } from "./rooms.dto.js";
import { RoomsService } from "./rooms.service.js";
import { data } from "./http.js";
import { SubmitTriviaAnswerDto } from "./room-games.dto.js";
import { RoomGamesService } from "./room-games.service.js";
import { RoomChatService } from "./room-chat.service.js";
import { SendRoomMessageDto } from "./room-chat.dto.js";

@Controller("rooms")
@UseGuards(UserAuthGuard)
export class RoomsController {
  constructor(private readonly rooms: RoomsService, private readonly games: RoomGamesService, private readonly chat: RoomChatService) {}

  @Get()
  async list(@CurrentUser() user: UserClaims, @Query() query: ListRoomsQueryDto): Promise<{ data: LiveRoomSummary[] }> {
    return data(await this.rooms.list(user.sub, query.language, query.category));
  }

  @Post()
  async create(@CurrentUser() user: UserClaims, @Body() body: CreateRoomDto): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.create(user.sub, body));
  }

  // Owner-only metadata, independent of public directory visibility or media readiness.
  @Get("current-hosted")
  @Header("Cache-Control", "private, no-store")
  async currentHosted(@CurrentUser() user: UserClaims) {
    return data({editorVersion:1,currentRoom:await this.rooms.currentHosted(user.sub)});
  }

  @Patch(":id")
  @Header("Cache-Control", "private, no-store")
  async updateHostedRoom(@CurrentUser() user: UserClaims,@Param("id") id:string,@Body() body:UpdateRoomDto) {
    return data(await this.rooms.updateHostedRoom(user.sub,id,body));
  }

  @Get(":id")
  async get(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.get(user.sub, id));
  }

  @Get(":id/media-token")
  async mediaToken(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: { serverUrl: string; participantToken: string; canPublishAudio: boolean; canPublishVideo: boolean; isCreatorHost: boolean } }> {
    return data(await this.rooms.getMediaToken(user.sub, id));
  }

  @Post(":id/join")
  @HttpCode(HttpStatus.OK)
  async join(@CurrentUser() user: UserClaims, @Param("id") id: string, @Body() body?: JoinRoomDto): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.join(user.sub, id, body?.adultFlirtConsent));
  }

  @Post(":id/leave")
  @HttpCode(HttpStatus.OK)
  async leave(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.leave(user.sub, id));
  }

  @Post(":id/speakers/:userId")
  @HttpCode(HttpStatus.OK)
  async promote(@CurrentUser() user: UserClaims, @Param("id") id: string, @Param("userId") targetId: string): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.promote(user.sub, id, targetId));
  }

  @Delete(":id/speakers/:userId")
  @HttpCode(HttpStatus.OK)
  async revokeSpeaker(@CurrentUser() user: UserClaims, @Param("id") id: string, @Param("userId") targetId: string): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.revokeSpeaker(user.sub, id, targetId));
  }

  @Post(":id/end")
  @HttpCode(HttpStatus.OK)
  async end(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: LiveRoomDetail }> {
    return data(await this.rooms.end(user.sub, id));
  }

  @Get(":id/speaker-requests/mine")
  async mySpeakerRequest(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomSpeakerRequest | null }> {
    return data(await this.rooms.mySpeakerRequest(user.sub, id));
  }

  @Get(":id/speaker-requests")
  async speakerRequests(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomSpeakerRequest[] }> {
    return data(await this.rooms.speakerRequests(user.sub, id));
  }

  @Post(":id/speaker-requests")
  @HttpCode(HttpStatus.OK)
  async requestToSpeak(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomSpeakerRequest }> {
    return data(await this.rooms.requestToSpeak(user.sub, id));
  }

  @Delete(":id/speaker-requests/mine")
  async cancelSpeakerRequest(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomSpeakerRequest }> {
    return data(await this.rooms.cancelSpeakerRequest(user.sub, id));
  }

  @Post(":id/speaker-requests/:requestId/accept")
  @HttpCode(HttpStatus.OK)
  async acceptSpeakerRequest(@CurrentUser() user: UserClaims, @Param("id") id: string, @Param("requestId") requestId: string): Promise<{ data: RoomSpeakerRequest }> {
    return data(await this.rooms.resolveSpeakerRequest(user.sub, id, requestId, "accept"));
  }

  @Post(":id/speaker-requests/:requestId/decline")
  @HttpCode(HttpStatus.OK)
  async declineSpeakerRequest(@CurrentUser() user: UserClaims, @Param("id") id: string, @Param("requestId") requestId: string): Promise<{ data: RoomSpeakerRequest }> {
    return data(await this.rooms.resolveSpeakerRequest(user.sub, id, requestId, "decline"));
  }

  @Get(":id/messages")
  async roomMessages(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomMessage[] }> {
    return data(await this.chat.list(user.sub, id));
  }

  @Post(":id/messages")
  @HttpCode(HttpStatus.CREATED)
  async sendRoomMessage(@CurrentUser() user: UserClaims, @Param("id") id: string, @Body() body: SendRoomMessageDto): Promise<{ data: RoomMessage }> {
    return data(await this.chat.send(user.sub, id, body.body));
  }

  @Get(":id/games/current")
  async currentGame(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomTriviaGame | null }> {
    return data(await this.games.current(user.sub, id));
  }

  @Get(":id/games")
  async gameHistory(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomTriviaHistoryItem[] }> {
    return data(await this.games.history(user.sub, id));
  }

  @Post(":id/games/trivia/start")
  @HttpCode(HttpStatus.OK)
  async startGame(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomTriviaGame }> {
    return data(await this.games.start(user.sub, id));
  }

  @Post(":id/games/trivia/answer")
  @HttpCode(HttpStatus.OK)
  async answerGame(@CurrentUser() user: UserClaims, @Param("id") id: string, @Body() body: SubmitTriviaAnswerDto): Promise<{ data: RoomTriviaGame }> {
    return data(await this.games.answer(user.sub, id, body.optionIndex));
  }

  @Post(":id/games/trivia/next")
  @HttpCode(HttpStatus.OK)
  async nextGameRound(@CurrentUser() user: UserClaims, @Param("id") id: string): Promise<{ data: RoomTriviaGame }> {
    return data(await this.games.next(user.sub, id));
  }
}
