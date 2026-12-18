import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { RoomTriviaGame, RoomTriviaHistoryItem, RoomTriviaTeam } from "@uokay/contracts";
import type { Prisma, RoomGameStatus } from "@prisma/client";
import { PrismaService } from "./prisma.service.js";
import { shouldRevealTriviaRound, TRIVIA_QUESTIONS, TRIVIA_ROUND_SECONDS } from "./trivia.js";

const MAX_TRIVIA_PLAYERS = 12;

const gameInclude = {
  players: { include: { user: { select: { id: true, nickname: true } }, answers: true }, orderBy: { joinedAt: "asc" as const } },
} satisfies Prisma.RoomGameInclude;
type GameRecord = Prisma.RoomGameGetPayload<{ include: typeof gameInclude }>;

@Injectable()
export class RoomGamesService {
  constructor(private readonly prisma: PrismaService) {}

  async current(userId: string, roomId: string): Promise<RoomTriviaGame | null> {
    await this.assertMember(userId, roomId);
    const game = await this.prisma.roomGame.findFirst({ where: { roomId }, include: gameInclude, orderBy: { createdAt: "desc" } });
    if (!game) return null;
    await this.assertNoBlockBetween(userId, game.players.map((player) => player.userId));
    return this.toView(game, userId);
  }

  async history(userId: string, roomId: string): Promise<RoomTriviaHistoryItem[]> {
    await this.assertMember(userId, roomId);
    const games = await this.prisma.roomGame.findMany({
      where: { roomId, status: "COMPLETED" },
      include: { players: { select: { teamNumber: true, score: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return games.map((game) => ({
      id: game.id,
      status: game.status,
      roundNumber: game.roundNumber,
      totalRounds: TRIVIA_QUESTIONS.length,
      playerCount: game.players.length,
      teams: summarizeTeams(game.players.map((player) => ({ teamNumber: player.teamNumber as 1 | 2, score: player.score })), game.status),
      createdAt: game.createdAt.toISOString(),
      completedAt: game.completedAt?.toISOString() ?? null,
    }));
  }

  async start(hostId: string, roomId: string): Promise<RoomTriviaGame> {
    await this.assertActiveUser(hostId);
    const room = await this.prisma.liveRoom.findUnique({
      where: { id: roomId },
      include: { participants: { where: { leftAt: null, user: { status: "ACTIVE" } }, orderBy: { joinedAt: "asc" }, include: { user: { select: { id: true, nickname: true, status: true } } } } },
    });
    if (!room) throw new NotFoundException({ code: "ROOM_NOT_FOUND", message: "The room was not found." });
    if (room.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "A game can only start in a live room." });
    if (room.hostUserId !== hostId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the room host can start a game." });
    const participants = room.participants.filter((participant) => participant.user.status === "ACTIVE");
    if (!participants.some((participant) => participant.userId === hostId)) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join the room before starting a game." });
    if (participants.length < 2) throw new ConflictException({ code: "GAME_NEEDS_PLAYERS", message: "At least two people must be in the room to start trivia." });
    if (participants.length > MAX_TRIVIA_PLAYERS) throw new ConflictException({ code: "GAME_PLAYER_LIMIT", message: `Trivia supports up to ${MAX_TRIVIA_PLAYERS} players per game.` });
    await this.assertNoBlockedPairs(participants.map((participant) => participant.userId));

    const now = new Date();
    try {
      await this.prisma.$transaction(async (tx) => {
        const active = await tx.roomGame.findUnique({ where: { activeRoomId: roomId }, select: { id: true } });
        if (active) throw new ConflictException({ code: "GAME_ALREADY_RUNNING", message: "A room game is already in progress." });
        await tx.roomGame.create({ data: {
          roomId, activeRoomId: roomId, kind: "TRIVIA", status: "IN_PROGRESS", roundNumber: 1,
          roundEndsAt: new Date(now.getTime() + TRIVIA_ROUND_SECONDS * 1000),
          players: { create: participants.map((participant, index) => ({ userId: participant.userId, nickname: participant.user.nickname, teamNumber: (index % 2) + 1 })) },
        } });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isUniqueConstraintError(error) || isSerializationError(error)) throw new ConflictException({ code: "GAME_ALREADY_RUNNING", message: "A room game is already in progress." });
      throw error;
    }
    return this.current(hostId, roomId) as Promise<RoomTriviaGame>;
  }

  async answer(userId: string, roomId: string, optionIndex: number): Promise<RoomTriviaGame> {
    await this.assertMember(userId, roomId);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) throw new BadRequestException({ code: "GAME_ANSWER_INVALID", message: "Choose one of the four answer options." });
    const game = await this.findActiveGame(roomId);
    await this.assertNoBlockBetween(userId, game.players.map((player) => player.userId));
    const player = game.players.find((item) => item.userId === userId);
    if (!player) throw new ForbiddenException({ code: "GAME_PLAYER_REQUIRED", message: "You were not in the room when this game started." });
    const question = TRIVIA_QUESTIONS[game.roundNumber - 1];
    if (!question) throw new ConflictException({ code: "GAME_ROUND_UNAVAILABLE", message: "This trivia round is unavailable." });
    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.roomGame.findUnique({ where: { id: game.id }, select: { status: true, roundNumber: true, roundEndsAt: true } });
        if (!current || current.status !== "IN_PROGRESS" || current.roundNumber !== game.roundNumber) throw new ConflictException({ code: "GAME_ROUND_CHANGED", message: "The game round has changed. Refresh the room." });
        if (current.roundEndsAt.getTime() <= Date.now()) throw new ConflictException({ code: "GAME_ROUND_CLOSED", message: "Time is up for this round." });
        await tx.roomGameAnswer.create({ data: { gameId: game.id, userId, roundNumber: game.roundNumber, optionIndex, isCorrect: optionIndex === question.correctOptionIndex } });
        if (optionIndex === question.correctOptionIndex) await tx.roomGamePlayer.update({ where: { gameId_userId: { gameId: game.id, userId } }, data: { score: { increment: 1 } } });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw new ConflictException({ code: "GAME_ANSWER_ALREADY_SUBMITTED", message: "You have already answered this round." });
      if (isSerializationError(error)) throw new ConflictException({ code: "GAME_ROUND_CHANGED", message: "The game changed while your answer was being saved. Refresh the room." });
      throw error;
    }
    return this.current(userId, roomId) as Promise<RoomTriviaGame>;
  }

  async next(hostId: string, roomId: string): Promise<RoomTriviaGame> {
    await this.assertMember(hostId, roomId);
    const room = await this.prisma.liveRoom.findUnique({ where: { id: roomId }, select: { hostUserId: true, status: true } });
    if (!room) throw new NotFoundException({ code: "ROOM_NOT_FOUND", message: "The room was not found." });
    if (room.hostUserId !== hostId) throw new ForbiddenException({ code: "ROOM_HOST_REQUIRED", message: "Only the room host can advance trivia." });
    if (room.status !== "LIVE") throw new ConflictException({ code: "ROOM_ENDED", message: "The room has ended." });
    const game = await this.findActiveGame(roomId);
    await this.assertNoBlockBetween(hostId, game.players.map((player) => player.userId));
    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.roomGame.findUnique({ where: { activeRoomId: roomId }, include: gameInclude });
        if (!current) throw new ConflictException({ code: "GAME_ROUND_CHANGED", message: "The game has changed. Refresh the room." });
        const answeredCount = await tx.roomGameAnswer.count({ where: { gameId: current.id, roundNumber: current.roundNumber } });
        if (!shouldRevealTriviaRound(current.players.length, answeredCount, current.roundEndsAt)) throw new ConflictException({ code: "GAME_ROUND_OPEN", message: "Wait for everyone to answer or for the round timer to finish." });
        const now = new Date();
        const result = current.roundNumber >= TRIVIA_QUESTIONS.length
          ? await tx.roomGame.updateMany({ where: { id: current.id, activeRoomId: roomId, status: "IN_PROGRESS", roundNumber: current.roundNumber }, data: { status: "COMPLETED", activeRoomId: null, completedAt: now } })
          : await tx.roomGame.updateMany({ where: { id: current.id, activeRoomId: roomId, status: "IN_PROGRESS", roundNumber: current.roundNumber }, data: { roundNumber: { increment: 1 }, roundEndsAt: new Date(now.getTime() + TRIVIA_ROUND_SECONDS * 1000) } });
        if (result.count !== 1) throw new ConflictException({ code: "GAME_ROUND_CHANGED", message: "The game round already changed. Refresh the room." });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (isSerializationError(error)) throw new ConflictException({ code: "GAME_ROUND_CHANGED", message: "The game round changed. Refresh the room." });
      throw error;
    }
    return this.current(hostId, roomId) as Promise<RoomTriviaGame>;
  }

  private async findActiveGame(roomId: string): Promise<GameRecord> {
    const game = await this.prisma.roomGame.findUnique({ where: { activeRoomId: roomId }, include: gameInclude });
    if (!game) throw new NotFoundException({ code: "GAME_NOT_FOUND", message: "There is no trivia game in progress." });
    return game;
  }

  private async assertMember(userId: string, roomId: string): Promise<void> {
    const membership = await this.prisma.roomParticipant.findFirst({ where: { roomId, userId, leftAt: null, user: { status: "ACTIVE" }, room: { status: "LIVE" } }, select: { id: true } });
    if (!membership) throw new ForbiddenException({ code: "ROOM_MEMBERSHIP_REQUIRED", message: "Join a live room before accessing its game." });
  }

  private async assertActiveUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } });
    if (!user) throw new ForbiddenException({ code: "ACCOUNT_UNAVAILABLE", message: "An active account is required for this game." });
  }

  private async assertNoBlockBetween(userId: string, participantIds: string[]): Promise<void> {
    const ids = [...new Set(participantIds)].filter((id) => id !== userId);
    if (ids.length === 0) return;
    const block = await this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: { in: ids } }, { blockerId: { in: ids }, blockedId: userId }] }, select: { id: true } });
    if (block) throw new ForbiddenException({ code: "GAME_BLOCKED_PAIR", message: "A room participant has blocked or been blocked by your account." });
  }

  private async assertNoBlockedPairs(participantIds: string[]): Promise<void> {
    const ids = [...new Set(participantIds)];
    if (ids.length < 2) return;
    const block = await this.prisma.userBlock.findFirst({ where: { OR: [{ blockerId: { in: ids }, blockedId: { in: ids } }] }, select: { id: true } });
    if (block) throw new ForbiddenException({ code: "GAME_BLOCKED_PAIR", message: "A blocked pair is present in the room. Resolve the room membership before starting trivia." });
  }

  private toView(game: GameRecord, userId: string): RoomTriviaGame {
    const question = TRIVIA_QUESTIONS[game.roundNumber - 1];
    const roundAnswers = game.players.flatMap((player) => player.answers.filter((answer) => answer.roundNumber === game.roundNumber));
    const reveal = game.status !== "IN_PROGRESS" || shouldRevealTriviaRound(game.players.length, roundAnswers.length, game.roundEndsAt);
    return {
      id: game.id,
      roomId: game.roomId,
      kind: "TRIVIA",
      status: game.status as RoomGameStatus,
      roundNumber: game.roundNumber,
      totalRounds: TRIVIA_QUESTIONS.length,
      roundEndsAt: game.roundEndsAt.toISOString(),
      myAnswer: roundAnswers.find((answer) => answer.userId === userId)?.optionIndex ?? null,
      reveal,
      correctOptionIndex: reveal ? question?.correctOptionIndex ?? null : null,
      question: question ? { id: question.id, prompt: question.prompt, options: question.options } : null,
      players: game.players.map((player) => ({ userId: player.userId, nickname: player.nickname, teamNumber: player.teamNumber as 1 | 2, score: player.score, answeredCurrentRound: roundAnswers.some((answer) => answer.userId === player.userId) })),
      teams: summarizeTeams(game.players.map((player) => ({ teamNumber: player.teamNumber as 1 | 2, score: player.score })), game.status),
      createdAt: game.createdAt.toISOString(),
      completedAt: game.completedAt?.toISOString() ?? null,
    };
  }
}

export function summarizeTeams(players: { teamNumber: 1 | 2; score: number }[], status: RoomGameStatus): RoomTriviaTeam[] {
  const scores: [number, number] = [0, 0];
  for (const player of players) {
    const teamIndex = player.teamNumber === 1 ? 0 : 1;
    scores[teamIndex] = scores[teamIndex] + player.score;
  }
  const winningScore = Math.max(...scores);
  const draw = scores[0] === scores[1];
  return scores.map((score, index) => ({ teamNumber: (index + 1) as 1 | 2, score, winner: status === "COMPLETED" && !draw && score === winningScore })) as RoomTriviaTeam[];
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function isSerializationError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
