import { randomUUID } from "node:crypto";
import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { DIRECT_AUDIO_WAITING_PROTOCOL, type CallFeedback, type CallFeedbackTag as ContractCallFeedbackTag, type CallHistoryItem, type CallMediaStatus, type CallSession, type CallWaitingLease, type MatchPreferences, type SubmitCallFeedbackRequest } from "@uokay/contracts";
import { CallMode, CallStatus, Prisma } from "@prisma/client";
import { AccessToken, RoomServiceClient, TrackSource, WebhookReceiver, type WebhookEvent } from "livekit-server-sdk";
import { readCallRouting } from "./call-routing-store.js";
import { P2P_ROUTING_READY } from "./p2p-runtime-readiness.js";
import { defaultCallProvider, usableCallProvider, compatibleOneToOneProvider } from "./call-routing-policy.js";
import { closeLiveKitCallRooms, liveKitCallMediaConfigured, terminateCallsAndCollectMedia, type CallMediaRoom } from "./call-media-rtc.js";
import { applyProviderPresenceEvent, classifyCallMediaWebhook, summarizeCallMediaStatus, type ProviderPresenceState } from "./call-media-webhook.js";
import { configuration } from "./config.js";
import { qaRtcPairAllowed } from "./qa-rtc-pair.js";
import { PrismaService } from "./prisma.service.js";
import { waitingRoomOriginFor } from "./background-waiting-policy.js";
import { backgroundWaitingReady, grantBackgroundWaiting, readBackgroundWaiting } from "./background-waiting.service.js";
import { enqueueDirectRingPush } from "./incoming-call-outbox.js";
import { NativePushDispatcher } from "./native-push.service.js";
import { calculateAge, toUserProfile } from "./users.js";

@Injectable()
export class CallsService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly nativePush?: NativePushDispatcher) {}

  private notifyCommittedRing(call: CallSession): void {
    if (call.status !== "RINGING") return;
    // Delivery cannot roll back or delay an otherwise valid call.
    void this.nativePush?.notifyCommittedIncomingCall(call.id).catch(() => undefined);
  }

  directAudioWaitingCapability() {
    return { protocol: DIRECT_AUDIO_WAITING_PROTOCOL, available: configuration.livekitCallRoomsExplicitOnly && liveKitCallMediaConfigured() } as const;
  }

  async joinWaitingRoom(userId: string, mode: "AUDIO" | "VIDEO", directAudioJoin = false): Promise<CallWaitingLease> {
    if (directAudioJoin && mode !== "AUDIO") throw new ForbiddenException({ code: "DIRECT_WAITING_AUDIO_ONLY", message: "Direct Waiting Room joins are available for audio only." });
    if (directAudioJoin && (!configuration.livekitCallRoomsExplicitOnly || !liveKitCallMediaConfigured())) {
      throw new ServiceUnavailableException({ code: "CALL_MEDIA_UNAVAILABLE", message: "Direct audio joins are unavailable until secure call media is ready." });
    }
    return this.prisma.$transaction(async tx => {
      await lockMatchmakingUsers(tx, [userId]);
      const now = new Date();
      if (!await isWaitingPresenceEligible(tx, userId, now)) throw new ForbiddenException({ code: "WAITING_NOT_AVAILABLE", message: "Set your presence to Online before joining a waiting room." });
      if (await hasEngagedCall(tx, userId)) throw new ConflictException({ code: "CALL_ALREADY_ENGAGED", message: "End or cancel the current call before joining a waiting room." });
      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + WAITING_CALL_TTL_MS);
      await tx.user.update({ where: { id: userId }, data: { waitingCallLeaseId: id, waitingCallMode: mode, waitingCallExpiresAt: expiresAt, waitingCallDirectAudioJoin: directAudioJoin } });
      return { id, mode, expiresAt: expiresAt.toISOString(), directAudioJoin };
    });
  }

  async enableBackgroundWaiting(userId: string, sessionId: string, waitingId: string, installationId: string, registrationId: string) {
    return this.prisma.$transaction(tx => grantBackgroundWaiting(tx, userId, sessionId, waitingId, installationId, registrationId,
      (provider, environment) => this.nativePush?.canDeliverIncomingTo(provider, environment) ?? false));
  }

  async renewWaitingRoom(userId: string, id: string, sessionId?: string): Promise<CallWaitingLease> {
    return this.prisma.$transaction(async tx => {
      await lockMatchmakingUsers(tx, [userId]);
      const now = new Date();
      if (!await isWaitingPresenceEligible(tx, userId, now) || await hasEngagedCall(tx, userId)) throw new ConflictException({ code: "WAITING_NOT_AVAILABLE", message: "Waiting ended because your call availability changed." });
      if (backgroundWaitingReady() && sessionId) {
        const bound = await tx.backgroundCallLease.findFirst({ where: { userId, sessionId, waitingLeaseId: id, revokedAt: null, expiresAt: { gt: now } }, select: { registrationId: true, waitingMode: true } });
        if (bound?.waitingMode) {
          const valid = await readBackgroundWaiting(tx, bound.registrationId, bound.waitingMode, (p, e) => this.nativePush?.canDeliverIncomingTo(p, e) ?? false, now);
          if (!valid) throw new ConflictException({ code: "WAITING_NOT_AVAILABLE", message: "Background waiting ended. Join again." });
          return { id, mode: bound.waitingMode, expiresAt: valid.expiresAt.toISOString(), directAudioJoin: false };
        }
      }
      const current = await tx.user.findFirst({ where: { id: userId, waitingCallLeaseId: id, waitingCallExpiresAt: { gt: now } }, select: { waitingCallMode: true, waitingCallDirectAudioJoin: true } });
      if (!current?.waitingCallMode) throw new NotFoundException({ code: "WAITING_EXPIRED", message: "Your waiting room expired. Join again." });
      const expiresAt = new Date(now.getTime() + WAITING_CALL_TTL_MS);
      const changed = await tx.user.updateMany({ where: { id: userId, waitingCallLeaseId: id, waitingCallExpiresAt: { gt: now } }, data: { waitingCallExpiresAt: expiresAt } });
      if (!changed.count) throw new NotFoundException({ code: "WAITING_EXPIRED", message: "Your waiting room expired. Join again." });
      return { id, mode: current.waitingCallMode, expiresAt: expiresAt.toISOString(), directAudioJoin: current.waitingCallDirectAudioJoin };
    });
  }

  async leaveWaitingRoom(userId: string, id: string): Promise<{ left: true }> {
    // An old client can never clear a newer lease or another account's state.
    await this.prisma.$transaction(async tx => {
      await lockMatchmakingUsers(tx, [userId]);
      await tx.user.updateMany({ where: { id: userId, waitingCallLeaseId: id }, data: { waitingCallLeaseId: null, waitingCallMode: null, waitingCallExpiresAt: null, waitingCallDirectAudioJoin: false } });
      if (backgroundWaitingReady()) await tx.backgroundCallLease.updateMany({ where: { userId, waitingLeaseId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    return { left: true };
  }

  async startDirectCall(userId: string, participantId: string, mode: "AUDIO" | "VIDEO"): Promise<CallSession> {
    let endedRooms: CallMediaRoom[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      await lockMatchmakingUsers(tx, [userId, participantId]);
      endedRooms = await expireStaleCallSessions(tx, new Date(), [userId, participantId]);
      return this.startDirectCallLocked(tx, userId, participantId, mode, true);
    });
    await closeLiveKitCallRooms(endedRooms);
    if (!configuration.durableDirectIncomingCallPushEnabled) this.notifyCommittedRing(result);
    return result;
  }

  async startMatrimonyIntroductionCall(userId: string, interestId: string, mode: "AUDIO" | "VIDEO"): Promise<CallSession> {
    let endedRooms: CallMediaRoom[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const interest = await tx.matrimonyInterest.findFirst({
        where: { id: interestId, status: "ACCEPTED", OR: [{ senderId: userId }, { receiverId: userId }] },
        select: { senderId: true, receiverId: true },
      });
      if (!interest) throw new ForbiddenException({ code: "MATRIMONY_MUTUAL_CONSENT_REQUIRED", message: "Accepting a Matrimony interest is required before an introduction call." });
      const participantId = interest.senderId === userId ? interest.receiverId : interest.senderId;
      await lockMatchmakingUsers(tx, [userId, participantId]);
      endedRooms = await expireStaleCallSessions(tx, new Date(), [userId, participantId]);
      await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
        SELECT "userId" FROM "matrimony_profiles"
        WHERE "userId" IN (${Prisma.join([userId, participantId])})
        FOR SHARE
      `);

      const consentingProfiles = await tx.matrimonyProfile.findMany({
        where: { userId: { in: [userId, participantId] }, enabled: true, consentAt: { not: null }, user: { status: "ACTIVE", isDevelopmentSeed: false } },
        select: { userId: true, user: { select: { dateOfBirth: true, status: true } } },
      });
      if (consentingProfiles.length !== 2 || consentingProfiles.some((profile) => profile.user.status !== "ACTIVE" || !profile.user.dateOfBirth || calculateAge(profile.user.dateOfBirth) < 18)) {
        throw new ForbiddenException({ code: "MATRIMONY_OPT_IN_REQUIRED", message: "Both members must be adults with active, opted-in Matrimony profiles." });
      }
      return this.startDirectCallLocked(tx, userId, participantId, mode);
    });
    await closeLiveKitCallRooms(endedRooms);
    this.notifyCommittedRing(result);
    return result;
  }

  private async startDirectCallLocked(tx: Prisma.TransactionClient, userId: string, participantId: string, mode: "AUDIO" | "VIDEO", durableDirect = false): Promise<CallSession> {
    if (userId === participantId) throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "You cannot call yourself." });
    const now = new Date();
    if (!await isCurrentCallEligible(tx, userId, mode, now)) throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "This account is not currently available for this call type." });
    if (await hasEngagedCall(tx, userId)) throw new ConflictException({ code: "CALL_ALREADY_ENGAGED", message: "End or cancel your current call before starting another." });
    const availableSince = new Date(now.getTime() - PRESENCE_TTL_MS);
    const participant = await tx.user.findFirst({ where: { id: participantId, status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff(now) }, ...instantCallPresenceFilter(now), lastSeenAt: { gt: availableSince }, ...callModeAvailability(mode) } });
    if (!participant) throw new ConflictException({ code: "PARTICIPANT_UNAVAILABLE", message: "This person is no longer online for that call type." });
    if (await hasEngagedCall(tx, participantId)) throw new ConflictException({ code: "PARTICIPANT_UNAVAILABLE", message: "This person is already in a call." });
    const blocked = await tx.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: participantId }, { blockerId: participantId, blockedId: userId }] }, select: { id: true } });
    if (blocked) throw new ForbiddenException({ code: "PARTICIPANT_UNAVAILABLE", message: "This person is unavailable." });
    const provider = requireUsableCallProvider(await rtcProviderForDirectPair(tx, userId, participantId, now));
    const call = await tx.callSession.create({ data: { initiatorId: userId, receiverId: participantId, mode: mode as CallMode, status: CallStatus.RINGING, provider }, include: { receiver: true } });
    if (durableDirect) await enqueueDirectRingPush(tx, call, now);
    return this.toWire(call, call.receiver);
  }

  async startMatch(userId: string, preferences: MatchPreferences, directAudioWaitingProtocol?: string): Promise<CallSession> {
    if (directAudioWaitingProtocol !== undefined) {
      if (directAudioWaitingProtocol !== DIRECT_AUDIO_WAITING_PROTOCOL || preferences.mode !== "AUDIO") {
        throw new ForbiddenException({ code: "DIRECT_WAITING_PROTOCOL_UNSUPPORTED", message: "This direct audio Waiting Room request is not supported." });
      }
      return this.startDirectAudioWaitingMatch(userId, preferences);
    }
    requireUsableCallProvider(await rtcProviderForNewMatch(this.prisma));
    // Finish global stale-call writes before acquiring participant rows. Mixing
    // those locks in the opposite order from direct calls can deadlock.
    const endedRooms = await this.prisma.$transaction(tx => expireStaleCallSessions(tx, new Date()));
    await closeLiveKitCallRooms(endedRooms);
    let durableBackgroundRingId: string | null = null;
    const result = await this.prisma.$transaction(async (tx) => {
      const selectedProvider = requireUsableCallProvider(await rtcProviderForNewMatch(tx));
      const excluded = new Set([userId]);
      const now = new Date();
      const availableSince = new Date(now.getTime() - PRESENCE_TTL_MS);
      const activeCallStatuses = [CallStatus.QUEUED, CallStatus.RINGING, CallStatus.ACTIVE];

      await lockMatchmakingUsers(tx, [userId]);
      if (!await isActiveUser(tx, userId)) {
        throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "This account cannot start a call." });
      }
      if (await hasEngagedCall(tx, userId)) {
        throw new ConflictException({ code: "CALL_ALREADY_ENGAGED", message: "End or cancel your current call before starting another." });
      }
      const callerPresence = await tx.user.findFirst({ where: { id: userId, status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff(now) }, ...instantCallPresenceFilter(now), lastSeenAt: { gt: availableSince }, ...callModeAvailability(preferences.mode) }, select: { id: true } });
      if (!callerPresence) throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "Set your presence to Online before starting a call." });
      const matcher = await tx.user.findUnique({
        where: { id: userId },
        select: { gender: true, discoveryPreference: true },
      });
      const queuedMatch = await this.matchQueuedRequest(tx, userId, matcher, preferences, availableSince, selectedProvider);
      if (queuedMatch) return queuedMatch;

      for (;;) {
        const blocked = await tx.userBlock.findMany({
          where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
          select: { blockerId: true, blockedId: true },
        });
        for (const item of blocked) { excluded.add(item.blockerId); excluded.add(item.blockedId); }

        const candidate = await tx.user.findFirst({
          where: {
            id: { notIn: [...excluded] },
            status: "ACTIVE",
            dateOfBirth: { lte: adultBirthdateCutoff(now) },
            ...instantCallPresenceFilter(now),
            lastSeenAt: { gt: availableSince },
            ...randomReceiverModeAvailability(preferences.mode, now),
            initiatedCalls: { none: { status: { in: activeCallStatuses } } },
            receivedCalls: { none: { status: { in: activeCallStatuses } } },
            ...(preferences.languages.length ? { languages: { hasSome: preferences.languages } } : {}),
            ...(preferences.interests.length ? { interests: { hasSome: preferences.interests } } : {}),
          },
          orderBy: [{ lastSeenAt: "desc" }, { createdAt: "asc" }],
        });

        // The request already holds its caller row. Never wait for another
        // caller that may simultaneously be trying to match ours.
        if (candidate && !await tryLockMatchmakingCandidate(tx, candidate.id)) {
          excluded.add(candidate.id);
          continue;
        }
        if (!await isActiveUser(tx, userId)) {
          throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "This account cannot start a call." });
        }
        if (await hasEngagedCall(tx, userId)) {
          throw new ForbiddenException({ code: "CALL_ALREADY_ENGAGED", message: "End or cancel your current call before starting another." });
        }

        if (!candidate) {
          const waitingRing = await this.matchBackgroundWaiting(tx, userId, matcher, preferences, selectedProvider, excluded);
          if (waitingRing) { durableBackgroundRingId = waitingRing.id; return waitingRing; }
          const queued = await tx.callSession.create({
            data: {
              initiatorId: userId,
              receiverId: null,
              mode: preferences.mode as CallMode,
              status: CallStatus.QUEUED,
              provider: selectedProvider,
            },
            include: { receiver: true },
          });
          return this.toWire(queued, null);
        }

        const eligibleAt = new Date();
        const eligibleCandidate = await isEligibleCandidate(tx, candidate.id, new Date(eligibleAt.getTime() - PRESENCE_TTL_MS), preferences, eligibleAt);
        if (!eligibleCandidate) {
          excluded.add(candidate.id);
          continue;
        }
        const candidatePreferences = await tx.user.findUnique({
          where: { id: candidate.id },
          select: { gender: true, discoveryPreference: true },
        });
        if (!isDiscoveryPreferenceCompatible(matcher, candidatePreferences)) {
          excluded.add(candidate.id);
          continue;
        }
        const candidateBlocked = await tx.userBlock.findFirst({
          where: { OR: [{ blockerId: userId, blockedId: candidate.id }, { blockerId: candidate.id, blockedId: userId }] },
          select: { id: true },
        });
        if (candidateBlocked) {
          excluded.add(candidate.id);
          continue;
        }

        const call = await tx.callSession.create({
          data: {
            initiatorId: userId,
            receiverId: candidate.id,
            ...(eligibleCandidate.waitingCallLeaseId && eligibleCandidate.waitingCallMode === preferences.mode && eligibleCandidate.waitingCallExpiresAt && eligibleCandidate.waitingCallExpiresAt > eligibleAt ? { receiverWaitingLeaseId: eligibleCandidate.waitingCallLeaseId } : {}),
            mode: preferences.mode as CallMode,
            status: CallStatus.RINGING,
            provider: selectedProvider,
          },
          include: { receiver: true },
        });
        return this.toWire(call, call.receiver);
      }
    });
    if (durableBackgroundRingId !== result.id) this.notifyCommittedRing(result);
    return result;
  }

  /** A distinct, opt-in path. The joiner asks for this protocol explicitly;
   * the owner must have separately consented on their current AUDIO lease. */
  private async startDirectAudioWaitingMatch(userId: string, preferences: MatchPreferences): Promise<CallSession> {
    if (!configuration.livekitCallRoomsExplicitOnly || !liveKitCallMediaConfigured()) {
      throw new ServiceUnavailableException({ code: "CALL_MEDIA_UNAVAILABLE", message: "Direct audio joins are unavailable until secure call media is ready." });
    }
    const staleRooms = await this.prisma.$transaction(tx => expireStaleCallSessions(tx, new Date()));
    await closeLiveKitCallRooms(staleRooms);
    return this.prisma.$transaction(async tx => {
      await lockMatchmakingUsers(tx, [userId]);
      let now = new Date();
      if (!await isCurrentCallEligible(tx, userId, "AUDIO", now)) {
        throw new ForbiddenException({ code: "CALL_NOT_STARTABLE", message: "Set your presence to Online and enable audio calls before joining." });
      }
      if (await hasEngagedCall(tx, userId)) {
        throw new ConflictException({ code: "CALL_ALREADY_ENGAGED", message: "End or cancel the current call before joining another." });
      }
      const matcher = await tx.user.findUnique({ where: { id: userId }, select: { gender: true, discoveryPreference: true } });
      const excluded = new Set([userId]);
      const blocked = await tx.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true } });
      for (const item of blocked) { excluded.add(item.blockerId); excluded.add(item.blockedId); }
      for (;;) {
        const candidate = await tx.user.findFirst({
          where: {
            id: { notIn: [...excluded] }, status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff(now) },
            ...instantCallPresenceFilter(now), lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) },
            acceptedPrivacyAt: { not: null }, offlineSinceAt: null,
            waitingCallLeaseId: { not: null }, waitingCallMode: "AUDIO", waitingCallDirectAudioJoin: true, waitingCallExpiresAt: { gt: now },
            initiatedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
            receivedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
            ...(preferences.languages.length ? { languages: { hasSome: preferences.languages } } : {}),
            ...(preferences.interests.length ? { interests: { hasSome: preferences.interests } } : {}),
          },
          orderBy: [{ lastSeenAt: "desc" }, { createdAt: "asc" }],
        });
        if (!candidate) throw new ConflictException({ code: "WAITING_AUDIO_NO_MATCH", message: "No eligible person has opted into direct audio joins right now." });
        if (!await tryLockMatchmakingCandidate(tx, candidate.id)) { excluded.add(candidate.id); continue; }
        now = new Date();
        const owner = await tx.user.findFirst({ where: {
          id: candidate.id, status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff(now) },
          ...instantCallPresenceFilter(now), lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) },
          acceptedPrivacyAt: { not: null }, offlineSinceAt: null,
          waitingCallLeaseId: candidate.waitingCallLeaseId, waitingCallMode: "AUDIO", waitingCallDirectAudioJoin: true, waitingCallExpiresAt: { gt: now },
          initiatedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
          receivedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
        } });
        if (!owner || !owner.waitingCallLeaseId || !owner.waitingCallExpiresAt || owner.waitingCallExpiresAt <= now || await hasEngagedCall(tx, owner.id)) {
          excluded.add(candidate.id); continue;
        }
        if (!matchesRequestedProfile(owner, preferences) || !isDiscoveryPreferenceCompatible(matcher, owner)) { excluded.add(candidate.id); continue; }
        if (await tx.userBlock.findFirst({ where: { OR: [{ blockerId: userId, blockedId: owner.id }, { blockerId: owner.id, blockedId: userId }] }, select: { id: true } })) {
          excluded.add(candidate.id); continue;
        }
        const provider = await rtcProviderForDirectPair(tx, userId, owner.id, now);
        if (provider !== "LIVEKIT_LOCAL" || !await usablePinnedCallProvider(tx, provider, userId, owner.id, now)) {
          throw new ServiceUnavailableException({ code: "CALL_MEDIA_UNAVAILABLE", message: "Secure audio media is not ready for this pair." });
        }
        const call = await tx.callSession.create({ data: {
          initiatorId: userId, receiverId: owner.id, receiverWaitingLeaseId: owner.waitingCallLeaseId,
          mode: CallMode.AUDIO, status: CallStatus.ACTIVE, provider,
          startedAt: now, lastActivityAt: now,
        }, include: { receiver: true } });
        const consumed = await tx.user.updateMany({ where: {
          id: owner.id, waitingCallLeaseId: owner.waitingCallLeaseId, waitingCallMode: "AUDIO",
          waitingCallDirectAudioJoin: true, waitingCallExpiresAt: { gt: now },
        }, data: { waitingCallLeaseId: null, waitingCallMode: null, waitingCallExpiresAt: null, waitingCallDirectAudioJoin: false } });
        if (consumed.count !== 1) throw new ConflictException({ code: "WAITING_AUDIO_LEASE_CONSUMED", message: "That Waiting Room invitation changed. Find another available person." });
        return this.toWire(call, call.receiver);
      }
    });
  }
  /** Opted-in random Waiting Room fallback only, not ordinary direct calls.
   * Caller row lock already held; take candidate rows with SKIP LOCKED. A
   * background ring is never committed without its exact device outbox row. */
  private async matchBackgroundWaiting(
    tx: Prisma.TransactionClient,
    callerId: string,
    matcher: { gender: "MALE" | "FEMALE" | "OTHER" | null; discoveryPreference: "WOMEN" | "MEN" | "EVERYONE" | null } | null,
    preferences: MatchPreferences,
    provider: string,
    excluded: Set<string>,
  ): Promise<CallSession | null> {
    if (!backgroundWaitingReady() || !this.nativePush) return null;
    const ready = (p: Parameters<NativePushDispatcher["canDeliverIncomingTo"]>[0], e: Parameters<NativePushDispatcher["canDeliverIncomingTo"]>[1]) => this.nativePush?.canDeliverIncomingTo(p, e) ?? false;
    const now = new Date();
    const candidates = await tx.backgroundCallLease.findMany({
      where: { userId: { notIn: [...excluded] }, waitingLeaseId: { not: null }, waitingMode: preferences.mode, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { issuedAt: "desc" }, take: MATCH_SEARCH_LIMIT, select: { registrationId: true, userId: true },
    });
    for (const candidate of candidates) {
      if (!await tryLockMatchmakingCandidate(tx, candidate.userId)) continue;
      const fresh = new Date();
      if (!await isCurrentCallEligible(tx, callerId, preferences.mode, fresh) || await hasEngagedCall(tx, callerId)) return null;
      const binding = await readBackgroundWaiting(tx, candidate.registrationId, preferences.mode, ready, fresh);
      if (!binding || binding.userId !== candidate.userId) continue;
      const receiver = binding.registration.user;
      if (!matchesRequestedProfile(receiver, preferences) || !isDiscoveryPreferenceCompatible(matcher, receiver) || await hasEngagedCall(tx, receiver.id)) continue;
      const blocked = await tx.userBlock.findFirst({ where: { OR: [{ blockerId: callerId, blockedId: receiver.id }, { blockerId: receiver.id, blockedId: callerId }] }, select: { id: true } });
      if (blocked) continue;
      const expiry = new Date(Math.min(fresh.getTime() + 30_000, binding.expiresAt.getTime(), binding.registration.session.expiresAt?.getTime() ?? Infinity));
      if (expiry.getTime() <= fresh.getTime() + 1000) continue;
      const call = await tx.callSession.create({ data: { initiatorId: callerId, receiverId: receiver.id,
        receiverWaitingLeaseId: binding.waitingLeaseId!, receiverBackgroundRegistrationId: binding.registrationId,
        mode: preferences.mode, status: "RINGING", provider }, include: { receiver: true } });
      await tx.incomingCallPushDelivery.create({ data: { callId: call.id, registrationId: binding.registrationId,
        recipientUserId: receiver.id, sessionId: binding.sessionId, installationId: binding.installationId,
        idempotencyKey: `incoming:${call.id}:${binding.registrationId}`, availableAt: fresh, expiresAt: expiry } });
      return this.toWire(call, call.receiver);
    }
    return null;
  }

  private async matchQueuedRequest(
    tx: Prisma.TransactionClient,
    userId: string,
    matcher: { gender: "MALE" | "FEMALE" | "OTHER" | null; discoveryPreference: "WOMEN" | "MEN" | "EVERYONE" | null } | null,
    preferences: MatchPreferences,
    availableSince: Date,
    selectedProvider: string,
  ): Promise<CallSession | null> {
    const matcherAvailability = await tx.user.findFirst({
      where: {
        id: userId,
        status: "ACTIVE",
        dateOfBirth: { lte: adultBirthdateCutoff() },
        ...instantCallPresenceFilter(),
        lastSeenAt: { gt: availableSince },
        ...callModeAvailability(preferences.mode),
      },
      select: { id: true },
    });
    if (!matcherAvailability) return null;

    const queuedRequests = await tx.callSession.findMany({
      where: {
        status: CallStatus.QUEUED,
        receiverId: null,
        mode: preferences.mode as CallMode,
        createdAt: { gt: new Date(Date.now() - MATCH_REQUEST_TTL_MS) },
        initiator: {
          status: "ACTIVE",
          dateOfBirth: { lte: adultBirthdateCutoff() },
          ...instantCallPresenceFilter(),
          lastSeenAt: { gt: availableSince },
          ...callModeAvailability(preferences.mode),
        },
      },
      orderBy: { createdAt: "asc" },
      take: MATCH_SEARCH_LIMIT,
      include: { initiator: true },
    });

    for (const queued of queuedRequests) {
      const queuedUserId = queued.initiatorId;
      if (queuedUserId === userId || !matchesRequestedProfile(queued.initiator, preferences)) continue;
      if (!isDiscoveryPreferenceCompatible(matcher, queued.initiator)) continue;

      if (!await tryLockMatchmakingCandidate(tx, queuedUserId)) continue;
      const freshMatcherAvailability = await tx.user.findFirst({
        where: {
          id: userId,
          status: "ACTIVE",
          dateOfBirth: { lte: adultBirthdateCutoff() },
          ...instantCallPresenceFilter(),
          lastSeenAt: { gt: availableSince },
          ...callModeAvailability(preferences.mode),
        },
        select: { id: true },
      });
      if (!freshMatcherAvailability || await hasEngagedCall(tx, userId)) continue;
      const currentQueued = await tx.callSession.findUnique({
        where: { id: queued.id },
        include: { initiator: true },
      });
      if (!currentQueued || currentQueued.status !== CallStatus.QUEUED || currentQueued.receiverId !== null || currentQueued.mode !== preferences.mode
        || currentQueued.createdAt.getTime() <= Date.now() - MATCH_REQUEST_TTL_MS) continue;

      const freshQueuedUser = await tx.user.findFirst({
        where: {
          id: queuedUserId,
          status: "ACTIVE",
          dateOfBirth: { lte: adultBirthdateCutoff() },
          ...instantCallPresenceFilter(),
          lastSeenAt: { gt: availableSince },
          ...callModeAvailability(preferences.mode),
        },
      });
      if (!freshQueuedUser || !matchesRequestedProfile(freshQueuedUser, preferences)) continue;
      if (!isDiscoveryPreferenceCompatible(matcher, freshQueuedUser)) continue;
      if (await hasEngagedCallExcept(tx, queuedUserId, queued.id)) continue;

      const blocked = await tx.userBlock.findFirst({
        where: { OR: [{ blockerId: userId, blockedId: queuedUserId }, { blockerId: queuedUserId, blockedId: userId }] },
        select: { id: true },
      });
      if (blocked) continue;

      if (!usableCallProvider(currentQueued.provider, configuration.nodeEnv === "test", P2P_ROUTING_READY) || currentQueued.provider !== selectedProvider) continue;
      const changed = await tx.callSession.updateMany({
        where: { id: queued.id, status: CallStatus.QUEUED, receiverId: null },
        data: { receiverId: userId, status: CallStatus.RINGING },
      });
      if (changed.count !== 1) continue;

      const paired = await tx.callSession.findUnique({
        where: { id: queued.id },
        include: { initiator: true, receiver: true },
      });
      if (!paired) continue;
      return { ...this.toWire(paired, paired.initiator), direction: "INCOMING" };
    }
    return null;
  }

  async get(userId: string, callId: string): Promise<CallSession> {
    let call = await this.prisma.callSession.findUnique({
      where: { id: callId },
      include: { initiator: true, receiver: true },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if (call.initiatorId !== userId && call.receiverId !== userId) {
      throw new ForbiddenException({ code: "CALL_FORBIDDEN", message: "You cannot access this call." });
    }
    if (call.status === CallStatus.ACTIVE && call.lastActivityAt.getTime() <= Date.now() - ACTIVE_CALL_ACTIVITY_TTL_MS) {
      const endedAt = new Date();
      const changed = await this.prisma.callSession.updateMany({
        where: { id: callId, status: CallStatus.ACTIVE, lastActivityAt: { lte: new Date(endedAt.getTime() - ACTIVE_CALL_ACTIVITY_TTL_MS) } },
        data: { status: CallStatus.ENDED, endedAt },
      });
      if (changed.count) {
        call = { ...call, status: CallStatus.ENDED, endedAt };
        await closeLiveKitCallRooms([call]);
      }
    } else if (call.status === CallStatus.ACTIVE && call.lastActivityAt.getTime() <= Date.now() - CALL_HEARTBEAT_WRITE_INTERVAL_MS) {
      const activityAt = new Date();
      const touched = await this.prisma.callSession.updateMany({
        where: { id: callId, status: CallStatus.ACTIVE, lastActivityAt: { lte: new Date(activityAt.getTime() - CALL_HEARTBEAT_WRITE_INTERVAL_MS) } },
        data: { lastActivityAt: activityAt },
      });
      if (touched.count) call.lastActivityAt = activityAt;
    }
    if (call.status === CallStatus.QUEUED && call.createdAt.getTime() <= Date.now() - MATCH_REQUEST_TTL_MS) {
      await this.prisma.callSession.updateMany({
        where: { id: callId, status: CallStatus.QUEUED },
        data: { status: CallStatus.CANCELLED, endedAt: new Date() },
      });
      call = await this.prisma.callSession.findUnique({
        where: { id: callId },
        include: { initiator: true, receiver: true },
      });
      if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    }
    if (call.status === CallStatus.RINGING && call.createdAt.getTime() <= Date.now() - RINGING_CALL_TTL_MS) {
      await this.prisma.callSession.updateMany({
        where: { id: callId, status: CallStatus.RINGING, receiverId: { not: null } },
        data: { status: CallStatus.MISSED, endedAt: new Date() },
      });
      call = await this.prisma.callSession.findUnique({ where: { id: callId }, include: { initiator: true, receiver: true } });
      if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    }
    const participant = call.initiatorId === userId ? call.receiver : call.initiator;
    return { ...this.toWire(call, participant), ...waitingRoomOriginFor(call, userId) };
  }

  async mediaStatus(userId: string, callId: string): Promise<CallMediaStatus> {
    const call = await this.prisma.callSession.findUnique({
      where: { id: callId },
      select: {
        initiatorId: true,
        receiverId: true,
        provider: true,
        status: true,
        initiatorProviderPresent: true,
        receiverProviderPresent: true,
      },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if (call.initiatorId !== userId && call.receiverId !== userId) throw new ForbiddenException({ code: "CALL_FORBIDDEN", message: "You cannot access this call." });

    return summarizeCallMediaStatus(call);
  }

  async handleLiveKitWebhook(rawBody: string, authorization: string | undefined): Promise<{ accepted: true; mediaDelivery: "UNVERIFIED" }> {
    if (!configuration.livekitCallRoomsExplicitOnly || !liveKitCallMediaConfigured() || !configuration.livekitApiKey || !configuration.livekitApiSecret) {
      throw new ForbiddenException({ code: "RTC_WEBHOOK_UNAVAILABLE", message: "Provider notifications are not enabled." });
    }
    if (!rawBody || Buffer.byteLength(rawBody, "utf8") > 128 * 1024) {
      throw new ForbiddenException({ code: "RTC_WEBHOOK_INVALID", message: "Provider notification could not be verified." });
    }

    let event: WebhookEvent;
    try {
      event = await new WebhookReceiver(configuration.livekitApiKey, configuration.livekitApiSecret).receive(rawBody, authorization);
    } catch {
      throw new ForbiddenException({ code: "RTC_WEBHOOK_INVALID", message: "Provider notification could not be verified." });
    }
    const roomName = event.room?.name;
    if (!roomName || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomName)) {
      throw new ForbiddenException({ code: "RTC_WEBHOOK_INVALID", message: "Provider notification could not be verified." });
    }

    const call = await this.prisma.callSession.findUnique({
      where: { id: roomName },
      select: { id: true, provider: true, status: true, mode: true, initiatorId: true, receiverId: true },
    });
    if (!call || (configuration.livekitQaPairEnabled && !await qaRtcPairAllowed(this.prisma, call.initiatorId, call.receiverId))) throw new ForbiddenException({ code: "RTC_WEBHOOK_INVALID", message: "Provider notification could not be verified." });
    const allowedTrackSources = call.mode === CallMode.VIDEO ? [TrackSource.MICROPHONE, TrackSource.CAMERA] : [TrackSource.MICROPHONE];
    const action = classifyCallMediaWebhook(event, call, allowedTrackSources);
    if (!action) throw new ForbiddenException({ code: "RTC_WEBHOOK_INVALID", message: "Provider notification could not be verified." });

    if (action.kind === "PRESENCE") await this.applyLiveKitPresence(call.id, action.userId, action.eventAt, action.present);
    if (action.kind === "ROOM_FINISHED") {
      await this.applyLiveKitPresence(call.id, call.initiatorId, action.eventAt, false);
      if (call.receiverId) await this.applyLiveKitPresence(call.id, call.receiverId, action.eventAt, false);
    }
    return { accepted: true, mediaDelivery: "UNVERIFIED" };
  }

  private async applyLiveKitPresence(callId: string, userId: string, eventAt: bigint, present: boolean): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = await this.prisma.callSession.findUnique({
        where: { id: callId },
        select: {
          initiatorId: true,
          receiverId: true,
          provider: true,
          status: true,
          initiatorProviderPresent: true,
          initiatorProviderEventAt: true,
          receiverProviderPresent: true,
          receiverProviderEventAt: true,
        },
      });
      if (!current || current.provider !== "LIVEKIT_LOCAL" || current.status !== CallStatus.ACTIVE || current.receiverId === null) return;
      const isInitiator = current.initiatorId === userId;
      if (!isInitiator && current.receiverId !== userId) return;
      const presentField = isInitiator ? "initiatorProviderPresent" : "receiverProviderPresent";
      const eventAtField = isInitiator ? "initiatorProviderEventAt" : "receiverProviderEventAt";
      const previous: ProviderPresenceState = { present: current[presentField], eventAt: current[eventAtField] };
      const next = applyProviderPresenceEvent(previous, eventAt, present);
      if (next.present === previous.present && next.eventAt === previous.eventAt) return;

      const where = isInitiator
        ? { id: callId, provider: "LIVEKIT_LOCAL", status: CallStatus.ACTIVE, initiatorProviderPresent: previous.present, initiatorProviderEventAt: previous.eventAt }
        : { id: callId, provider: "LIVEKIT_LOCAL", status: CallStatus.ACTIVE, receiverProviderPresent: previous.present, receiverProviderEventAt: previous.eventAt };
      const data = isInitiator
        ? { initiatorProviderPresent: next.present, initiatorProviderEventAt: next.eventAt }
        : { receiverProviderPresent: next.present, receiverProviderEventAt: next.eventAt };
      const updated = await this.prisma.callSession.updateMany({ where, data });
      if (updated.count === 1) return;
    }
    throw new ServiceUnavailableException({ code: "RTC_WEBHOOK_RETRY", message: "Provider notification could not be applied. Please retry." });
  }

  async current(userId: string): Promise<CallSession | null> {
    const now = new Date();
    const ringingCutoff = new Date(now.getTime() - RINGING_CALL_TTL_MS);
    const activeCutoff = new Date(now.getTime() - ACTIVE_CALL_ACTIVITY_TTL_MS);
    await this.prisma.callSession.updateMany({
      where: { status: CallStatus.QUEUED, createdAt: { lte: new Date(now.getTime() - MATCH_REQUEST_TTL_MS) } },
      data: { status: CallStatus.CANCELLED, endedAt: now },
    });
    await this.prisma.callSession.updateMany({
      where: { status: CallStatus.RINGING, receiverId: { not: null }, createdAt: { lte: ringingCutoff } },
      data: { status: CallStatus.MISSED, endedAt: now },
    });
    await closeLiveKitCallRooms(await terminateCallsAndCollectMedia(this.prisma,
      { status: CallStatus.ACTIVE, lastActivityAt: { lte: activeCutoff } },
      { status: CallStatus.ENDED, endedAt: now },
    ));
    const mayReceiveCalls = await this.prisma.user.findFirst({
      where: { id: userId, status: "ACTIVE", ...instantCallPresenceFilter(now) },
      select: { id: true },
    });
    if (!mayReceiveCalls) {
      await this.prisma.callSession.updateMany({
        where: { OR: [{ initiatorId: userId, status: { in: [CallStatus.QUEUED, CallStatus.RINGING] } }, { receiverId: userId, status: CallStatus.RINGING }] },
        data: { status: CallStatus.CANCELLED, endedAt: now },
      });
    }
    const call = await this.prisma.callSession.findFirst({
      where: {
        status: { in: ENGAGED_CALL_STATUSES },
        OR: [{ initiatorId: userId }, { receiverId: userId }],
      },
      // The persisted enum orders QUEUED < RINGING < ACTIVE. Recover an active call
      // before any anomalous newer ring, then use chronological order within a state.
      orderBy: [{ status: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      include: { initiator: true, receiver: true },
    });
    if (!call) return null;
    const incoming = call.receiverId === userId;
    const participant = incoming ? call.initiator : call.receiver;
    return { ...this.toWire(call, participant), ...waitingRoomOriginFor(call, userId), direction: incoming ? "INCOMING" : "OUTGOING" };
  }

  async getMediaToken(userId: string, callId: string): Promise<{ serverUrl: string; participantToken: string }> {
    if (!configuration.livekitCallRoomsExplicitOnly || !liveKitCallMediaConfigured() || !configuration.livekitUrl || !configuration.livekitApiKey || !configuration.livekitApiSecret) {
      throw new ForbiddenException({ code: "RTC_NOT_CONFIGURED", message: "Live audio and video are not configured for this local server." });
    }
    const call = await this.prisma.callSession.findUnique({
      where: { id: callId },
      select: { initiatorId: true, receiverId: true, status: true, provider: true, mode: true, lastActivityAt: true },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if ((call.initiatorId !== userId && call.receiverId !== userId) || call.status !== "ACTIVE"
      || call.provider !== "LIVEKIT_LOCAL" || call.lastActivityAt.getTime() <= Date.now() - ACTIVE_CALL_ACTIVITY_TTL_MS
      || (configuration.livekitQaPairEnabled && !await qaRtcPairAllowed(this.prisma, call.initiatorId, call.receiverId))) {
      throw new ForbiddenException({ code: "RTC_NOT_ALLOWED", message: "Only participants in an active call can join its media session." });
    }
    // Provision the exact two-person room explicitly. The recommended secure
    // self-hosted RTC profile disables automatic room creation for client JWTs.
    try {
      const url = (configuration.livekitControlUrl || configuration.livekitUrl).replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
      const rtc = new RoomServiceClient(url, configuration.livekitApiKey, configuration.livekitApiSecret, { requestTimeout: 3 });
      await rtc.createRoom({ name: callId, maxParticipants: 2 });
    } catch {
      throw new ServiceUnavailableException({ code: "RTC_UNAVAILABLE", message: "The call media service is unavailable. Please retry." });
    }
    // A call may have ended or been blocked while room provisioning was in flight.
    const current = await this.prisma.callSession.findUnique({ where: { id: callId }, select: { status: true, lastActivityAt: true, initiatorId: true, receiverId: true, provider: true } });
    if (!current || current.status !== "ACTIVE" || current.lastActivityAt.getTime() <= Date.now() - ACTIVE_CALL_ACTIVITY_TTL_MS
      || (configuration.livekitQaPairEnabled && (current.provider !== "LIVEKIT_LOCAL" || current.initiatorId !== call.initiatorId || current.receiverId !== call.receiverId || !await qaRtcPairAllowed(this.prisma, current.initiatorId, current.receiverId)))) {
      await closeLiveKitCallRooms([{ ...call, id: callId }]);
      throw new ForbiddenException({ code: "RTC_NOT_ALLOWED", message: "This call is no longer active." });
    }
    const token = new AccessToken(configuration.livekitApiKey, configuration.livekitApiSecret, {
      identity: userId,
      ttl: "2m",
    });
    token.addGrant({
      roomJoin: true, room: callId, canPublish: true, canSubscribe: true,
      canPublishSources: call.mode === "VIDEO" ? [TrackSource.MICROPHONE, TrackSource.CAMERA] : [TrackSource.MICROPHONE],
      canPublishData: false,
    });
    return { serverUrl: configuration.livekitUrl, participantToken: await token.toJwt() };
  }

  async accept(userId: string, callId: string, sessionId?: string): Promise<CallSession> {
    return this.prisma.$transaction(async (tx) => {
      let call = await tx.callSession.findUnique({ where: { id: callId } });
      if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
      if (call.receiverId !== userId) throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This call cannot be accepted by this account." });
      await lockMatchmakingUsers(tx, [userId, call.initiatorId]);
      call = await tx.callSession.findUnique({ where: { id: callId } });
      if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
      if (call.status === CallStatus.RINGING && call.createdAt.getTime() <= Date.now() - RINGING_CALL_TTL_MS) {
        const missed = await tx.callSession.updateMany({ where: { id: callId, status: CallStatus.RINGING, receiverId: userId }, data: { status: CallStatus.MISSED, endedAt: new Date() } });
        if (missed.count === 1) {
          const updated = await tx.callSession.findUnique({ where: { id: callId }, include: { initiator: true, receiver: true } });
          if (!updated) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
          return { ...this.toWire(updated, updated.initiator), ...waitingRoomOriginFor(updated, userId) };
        }
        throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This call can no longer be accepted." });
      }
      if (call.receiverId !== userId || call.status !== "RINGING") {
        throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This call cannot be accepted by this account." });
      }
      const now = new Date();
      if (call.receiverBackgroundRegistrationId) {
        if (!sessionId) throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "The original receiving session is required." });
        const lease = await readBackgroundWaiting(tx, call.receiverBackgroundRegistrationId, call.mode, (p, e) => this.nativePush?.canDeliverIncomingTo(p, e) ?? false, now);
        const delivery = await tx.incomingCallPushDelivery.findFirst({ where: { callId, registrationId: call.receiverBackgroundRegistrationId, recipientUserId: userId, sessionId, expiresAt: { gt: now }, status: { in: ["PENDING", "PROCESSING", "DELIVERED"] } } });
        if (!sessionId || !lease || lease.sessionId !== sessionId || lease.waitingLeaseId !== call.receiverWaitingLeaseId || !delivery || delivery.installationId !== lease.installationId) {
          throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This background Waiting Room invitation expired or was revoked." });
        }
      }
      const receiverEligible = await isCurrentCallEligible(tx, userId, call.mode, now, Boolean(call.receiverWaitingLeaseId));
      const initiatorEligible = await isCurrentCallEligible(tx, call.initiatorId, call.mode, now);
      if (!receiverEligible || !initiatorEligible) {
        throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "A participant is no longer active, adult, online, or available for this call type." });
      }
      const blocked = await tx.userBlock.findFirst({
        where: { OR: [{ blockerId: call.initiatorId, blockedId: userId }, { blockerId: userId, blockedId: call.initiatorId }] },
        select: { blockerId: true },
      });
      if (blocked) {
        throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This call cannot be accepted by this account." });
      }
      // Recheck both reservations under the same participant locks; a legacy or
      // concurrent conflicting session must never turn this ring into a second call.
      if (await hasEngagedCallExcept(tx, userId, callId) || await hasEngagedCallExcept(tx, call.initiatorId, callId)) {
        throw new ConflictException({ code: "CALL_ALREADY_ENGAGED", message: "A participant already has another call. End that call before accepting another." });
      }
      const allowMedia = await usablePinnedCallProvider(tx, call.provider, call.initiatorId, userId, now);
      // End an unavailable legacy ring without marking it connected or changing its immutable provider.
      const changed = await tx.callSession.updateMany({
        where: { id: callId, receiverId: userId, status: "RINGING" },
        data: allowMedia ? { status: "ACTIVE", startedAt: now, lastActivityAt: now } : { status: "FAILED", endedAt: now },
      });
      if (changed.count !== 1) {
        throw new ForbiddenException({ code: "CALL_NOT_ACCEPTABLE", message: "This call can no longer be accepted." });
      }
      const updated = await tx.callSession.findUnique({
        where: { id: callId }, include: { initiator: true, receiver: true },
      });
      if (!updated) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
      return { ...this.toWire(updated, updated.initiator), ...waitingRoomOriginFor(updated, userId) };
    });
  }

  async end(userId: string, callId: string): Promise<CallSession> {
    const call = await this.prisma.callSession.findUnique({
      where: { id: callId }, include: { initiator: true, receiver: true },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if (call.initiatorId !== userId && call.receiverId !== userId) {
      throw new ForbiddenException({ code: "CALL_FORBIDDEN", message: "You cannot end this call." });
    }
    if (call.status !== "ACTIVE" && call.status !== "RINGING") {
      throw new ForbiddenException({ code: "CALL_NOT_ACTIVE", message: "This call is no longer active." });
    }
    const changed = await this.prisma.callSession.updateMany({
      where: { id: callId, status: { in: ["ACTIVE", "RINGING"] } },
      data: { status: "ENDED", endedAt: new Date(), initiatorProviderPresent: false, receiverProviderPresent: false },
    });
    if (changed.count !== 1) {
      throw new ForbiddenException({ code: "CALL_NOT_ACTIVE", message: "This call is no longer active." });
    }
    if (call.status === "ACTIVE") await closeLiveKitCallRooms([call]);
    const updated = await this.prisma.callSession.findUnique({
      where: { id: callId }, include: { initiator: true, receiver: true },
    });
    if (!updated) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    const participant = updated.initiatorId === userId ? updated.receiver : updated.initiator;
    return this.toWire(updated, participant);
  }

  async cancel(userId: string, callId: string): Promise<CallSession> {
    // Compare-and-set distinguishes cancel-before-answer from a concurrent
    // accept. A retry of an already terminal call returns that same receipt.
    for (let attempt = 0; attempt < 3; attempt++) {
      const call = await this.prisma.callSession.findUnique({
        where: { id: callId }, include: { initiator: true, receiver: true },
      });
      if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
      if (call.initiatorId !== userId) throw new ForbiddenException({ code: "CALL_NOT_CANCELLABLE", message: "This call cannot be cancelled by this account." });
      if (!["QUEUED", "RINGING", "ACTIVE"].includes(call.status)) return this.toWire(call, call.receiver);
      const wasActive = call.status === "ACTIVE";
      const changed = await this.prisma.callSession.updateMany({
        where: { id: callId, initiatorId: userId, status: wasActive ? "ACTIVE" : { in: ["QUEUED", "RINGING"] } },
        data: { status: wasActive ? "ENDED" : "CANCELLED", endedAt: new Date(), initiatorProviderPresent: false, receiverProviderPresent: false },
      });
      if (changed.count !== 1) continue;
      if (wasActive) await closeLiveKitCallRooms([call]);
      const updated = await this.prisma.callSession.findUnique({ where: { id: callId }, include: { initiator: true, receiver: true } });
      if (!updated) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
      return this.toWire(updated, updated.receiver);
    }
    throw new ConflictException({ code: "CALL_NOT_CANCELLABLE", message: "Could not confirm call cancellation. Retry." });
  }

  async decline(userId: string, callId: string): Promise<CallSession> {
    const call = await this.prisma.callSession.findUnique({ where: { id: callId }, include: { initiator: true, receiver: true } });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if (call.receiverId !== userId || call.status !== CallStatus.RINGING) {
      throw new ForbiddenException({ code: "CALL_NOT_DECLINABLE", message: "This call cannot be declined by this account." });
    }
    const changed = await this.prisma.callSession.updateMany({
      where: { id: callId, receiverId: userId, status: CallStatus.RINGING },
      data: { status: CallStatus.DECLINED, endedAt: new Date() },
    });
    if (changed.count !== 1) throw new ConflictException({ code: "CALL_NOT_DECLINABLE", message: "This call can no longer be declined." });
    const updated = await this.prisma.callSession.findUnique({ where: { id: callId }, include: { initiator: true, receiver: true } });
    if (!updated) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    return this.toWire(updated, updated.receiver);
  }

  async submitFeedback(userId: string, callId: string, input: SubmitCallFeedbackRequest): Promise<CallFeedback> {
    const target = await this.feedbackTarget(userId, callId);
    const recipientId = target.initiatorId === userId ? target.receiverId : target.initiatorId;
    if (!recipientId || recipientId === userId) {
      throw new ConflictException({ code: "CALL_FEEDBACK_NOT_ELIGIBLE", message: "Feedback is available only for a call with another participant." });
    }

    const tags = [...new Set(input.tags ?? [])].sort() as ContractCallFeedbackTag[];
    const privateComment = input.privateComment?.trim() || null;
    const existing = await this.prisma.callFeedback.findUnique({
      where: { callSessionId_authorId: { callSessionId: callId, authorId: userId } },
    });
    if (existing) return this.resolveExistingFeedback(existing, callId, recipientId, input.rating, tags, privateComment);

    try {
      const created = await this.prisma.callFeedback.create({
        data: { callSessionId: callId, authorId: userId, recipientId, rating: input.rating, tags: tags as never, privateComment },
      });
      return toCallFeedback(created);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      const raced = await this.prisma.callFeedback.findUnique({
        where: { callSessionId_authorId: { callSessionId: callId, authorId: userId } },
      });
      if (raced) return this.resolveExistingFeedback(raced, callId, recipientId, input.rating, tags, privateComment);
      throw error;
    }
  }

  async getFeedback(userId: string, callId: string): Promise<CallFeedback | null> {
    await this.feedbackTarget(userId, callId);
    const feedback = await this.prisma.callFeedback.findUnique({
      where: { callSessionId_authorId: { callSessionId: callId, authorId: userId } },
    });
    return feedback ? toCallFeedback(feedback) : null;
  }

  private async feedbackTarget(userId: string, callId: string): Promise<{ initiatorId: string; receiverId: string | null }> {
    const call = await this.prisma.callSession.findUnique({
      where: { id: callId }, select: { initiatorId: true, receiverId: true, status: true },
    });
    if (!call) throw new NotFoundException({ code: "CALL_NOT_FOUND", message: "Call not found." });
    if (call.initiatorId !== userId && call.receiverId !== userId) {
      throw new ForbiddenException({ code: "CALL_FORBIDDEN", message: "You cannot access feedback for this call." });
    }
    if (!([CallStatus.ENDED, CallStatus.CANCELLED, CallStatus.DECLINED, CallStatus.MISSED, CallStatus.FAILED] as CallStatus[]).includes(call.status)) {
      throw new ConflictException({ code: "CALL_FEEDBACK_NOT_TERMINAL", message: "Feedback is available after the call has ended." });
    }
    return call;
  }

  private resolveExistingFeedback(
    feedback: Prisma.CallFeedbackGetPayload<Record<string, never>>,
    callId: string,
    recipientId: string,
    rating: number,
    tags: ContractCallFeedbackTag[],
    privateComment: string | null,
  ): CallFeedback {
    const existingTags = [...feedback.tags].sort();
    if (feedback.recipientId === recipientId && feedback.rating === rating
      && existingTags.length === tags.length && existingTags.every((tag, index) => tag === tags[index])
      && (feedback.privateComment?.trim() || null) === privateComment) {
      return toCallFeedback(feedback);
    }
    throw new ConflictException({ code: "CALL_FEEDBACK_ALREADY_SUBMITTED", message: "Feedback for this call has already been submitted." });
  }

  async history(userId: string, page: number, pageSize: number): Promise<{ items: CallHistoryItem[]; page: number; pageSize: number; total: number }> {
    const where = { OR: [{ initiatorId: userId }, { receiverId: userId }] };
    // Profile presence is UNKNOWN unless both current engaged-call relations are loaded.
    // Use the same safe relation filter for incoming and outgoing history peers.
    const peerPresence = {
      defaultAvatar: true,
      blocksMade: { where: { blockedId: userId }, select: { id: true } },
      blocksReceived: { where: { blockerId: userId }, select: { id: true } },
      initiatedCalls: { where: { status: { in: ENGAGED_CALL_STATUSES } }, select: { id: true } },
      receivedCalls: { where: { status: { in: ENGAGED_CALL_STATUSES } }, select: { id: true } },
    } as const;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.callSession.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize,
        include: {
          initiator: { include: peerPresence },
          receiver: { include: peerPresence },
        },
      }),
      this.prisma.callSession.count({ where }),
    ]);
    return {
      items: items.map((item) => {
        const participant = item.initiatorId === userId ? item.receiver : item.initiator;
        const blockStatus = participant as unknown as { blocksMade?: unknown[]; blocksReceived?: unknown[] } | null;
        return {
          ...this.toWire(item, participant, true),
          direction: item.receiverId === userId ? "INCOMING" : "OUTGOING",
          connectedDurationSeconds: item.startedAt && item.endedAt
            ? Math.max(0, Math.floor((item.endedAt.getTime() - item.startedAt.getTime()) / 1000))
            : null,
          interactionAllowed: Boolean(participant && !blockStatus?.blocksMade?.length && !blockStatus?.blocksReceived?.length),
        };
      }),
      page,
      pageSize,
      total,
    };
  }

  private toWire(call: Prisma.CallSessionGetPayload<Record<string, never>>, participant: Prisma.UserGetPayload<Record<string, never>> | null): CallSession;
  private toWire(call: Prisma.CallSessionGetPayload<Record<string, never>>, participant: Prisma.UserGetPayload<Record<string, never>> | null, history: true): CallHistoryItem;
  private toWire(call: Prisma.CallSessionGetPayload<Record<string, never>>, participant: Prisma.UserGetPayload<Record<string, never>> | null, history = false): CallSession | CallHistoryItem {
    const result: CallSession = {
      id: call.id,
      mode: call.mode as "AUDIO" | "VIDEO",
      status: call.status as CallSession["status"],
      participant: participant ? toUserProfile(participant, { activeCall: call.status === CallStatus.QUEUED || call.status === CallStatus.RINGING || call.status === CallStatus.ACTIVE }) : null,
      startedAt: call.startedAt?.toISOString() ?? null,
      endedAt: call.endedAt?.toISOString() ?? null,
      provider: call.provider as CallSession["provider"],
    };
    if (history) return { ...result, createdAt: call.createdAt.toISOString() };
    return result;
  }
}

async function rtcProviderForDirectPair(tx: Prisma.TransactionClient, initiator: string, receiver: string, now: Date): Promise<string> {
  const preference = await routingPreference(tx);
  const legacyProvider = configuration.livekitQaPairEnabled
    ? await qaRtcPairAllowed(tx, initiator, receiver, now) ? "LIVEKIT_LOCAL" : "LOCAL_SIMULATION"
    : rtcProvider();
  // No session-bound P2P advertisement is trusted yet. Both peers are unknown,
  // so even a future mistaken media-only enable cannot issue unsupported P2P.
  return compatibleOneToOneProvider(preference, currentRoutingCapabilities(), legacyProvider);
}

function requireUsableCallProvider(provider: string): string {
  if (!usableCallProvider(provider, configuration.nodeEnv === "test", P2P_ROUTING_READY)) {
    throw new ServiceUnavailableException({ code: "CALL_MEDIA_UNAVAILABLE", message: "Calls are unavailable right now. Please try again later." });
  }
  return provider;
}

function currentRoutingCapabilities() {
  return { qaPairOnly: configuration.livekitQaPairEnabled, liveKitConfigured: liveKitCallMediaConfigured(), explicitRooms: configuration.livekitCallRoomsExplicitOnly, p2pReady: P2P_ROUTING_READY };
}
async function routingPreference(tx: Pick<Prisma.TransactionClient, "$queryRaw">) {
  // Isolated legacy-unit test fixtures intentionally lack an actual policy DB.
  if (configuration.nodeEnv === "test") return "LIVEKIT" as const;
  try { return await readCallRouting(tx); } catch { throw new ServiceUnavailableException({ code: "CALL_MEDIA_UNAVAILABLE", message: "Call routing is unavailable." }); }
}
async function rtcProviderForNewMatch(tx: Pick<Prisma.TransactionClient, "$queryRaw">) {
  return compatibleOneToOneProvider(await routingPreference(tx), currentRoutingCapabilities(), rtcProvider());
}
async function usablePinnedCallProvider(tx: Prisma.TransactionClient, provider: string, initiatorId: string, receiverId: string, now: Date) {
  if (!usableCallProvider(provider, configuration.nodeEnv === "test", P2P_ROUTING_READY)) return false;
  if (provider === "P2P") return false; // require revalidated current-session capabilities before accepting P2P
  if (provider === "LIVEKIT_LOCAL") return configuration.livekitQaPairEnabled
    ? await qaRtcPairAllowed(tx, initiatorId, receiverId, now) : rtcProvider() === "LIVEKIT_LOCAL";
  return provider === rtcProvider(); // isolated test-only simulation
}
function rtcProvider(): string {
  // Random/match calls must stay signaling-only when the dedicated QA pair is enabled.
  return defaultCallProvider({ qaPairOnly: configuration.livekitQaPairEnabled, liveKitConfigured: liveKitCallMediaConfigured(), explicitRooms: configuration.livekitCallRoomsExplicitOnly });
}

function toCallFeedback(feedback: Prisma.CallFeedbackGetPayload<Record<string, never>>): CallFeedback {
  return {
    id: feedback.id,
    callId: feedback.callSessionId,
    rating: feedback.rating,
    tags: feedback.tags as ContractCallFeedbackTag[],
    privateComment: feedback.privateComment,
    createdAt: feedback.createdAt.toISOString(),
  };
}

const ENGAGED_CALL_STATUSES = [CallStatus.QUEUED, CallStatus.RINGING, CallStatus.ACTIVE];
const WAITING_CALL_TTL_MS = 45 * 1000;
const MATCH_REQUEST_TTL_MS = 2 * 60 * 1000;
const RINGING_CALL_TTL_MS = 90 * 1000;
const PRESENCE_TTL_MS = 5 * 60 * 1000;
const ACTIVE_CALL_ACTIVITY_TTL_MS = 5 * 60 * 1000;
const CALL_HEARTBEAT_WRITE_INTERVAL_MS = 30 * 1000;
const MATCH_SEARCH_LIMIT = 50;

async function lockMatchmakingUsers(tx: Prisma.TransactionClient, userIds: string[]): Promise<void> {
  const ids = [...new Set(userIds)].sort();
  await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "users"
    WHERE "id" IN (${Prisma.join(ids)})
    ORDER BY "id"
    FOR UPDATE
  `);
}

async function tryLockMatchmakingCandidate(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE SKIP LOCKED
  `);
  return rows.some(row => row.id === userId);
}

async function isActiveUser(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  return Boolean(await tx.user.findFirst({ where: { id: userId, status: "ACTIVE" }, select: { id: true } }));
}

function instantCallPresenceFilter(now = new Date()): Prisma.UserWhereInput {
  return {
    offlineSinceAt: null,
    OR: [
      { presencePreference: "ONLINE" },
      {
        presencePreference: "AWAY",
        OR: [
          { presencePreferenceStartsAt: { gt: now } },
          { presencePreferenceExpiresAt: { lte: now } },
        ],
      },
    ],
  };
}

async function hasEngagedCall(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  return Boolean(await tx.callSession.findFirst({
    where: {
      status: { in: ENGAGED_CALL_STATUSES },
      OR: [{ initiatorId: userId }, { receiverId: userId }],
    },
    select: { id: true },
  }));
}

async function hasEngagedCallExcept(tx: Prisma.TransactionClient, userId: string, excludedCallId: string): Promise<boolean> {
  return Boolean(await tx.callSession.findFirst({
    where: {
      id: { not: excludedCallId },
      status: { in: ENGAGED_CALL_STATUSES },
      OR: [{ initiatorId: userId }, { receiverId: userId }],
    },
    select: { id: true },
  }));
}

async function expireStaleCallSessions(tx: Prisma.TransactionClient, now: Date, userIds?: string[]): Promise<CallMediaRoom[]> {
  const partyScope = userIds ? { OR: [{ initiatorId: { in: userIds } }, { receiverId: { in: userIds } }] } : {};
  await tx.callSession.updateMany({
    where: { ...partyScope, status: CallStatus.QUEUED, createdAt: { lte: new Date(now.getTime() - MATCH_REQUEST_TTL_MS) } },
    data: { status: CallStatus.CANCELLED, endedAt: now },
  });
  await tx.callSession.updateMany({
    where: { ...partyScope, status: CallStatus.RINGING, receiverId: { not: null }, createdAt: { lte: new Date(now.getTime() - RINGING_CALL_TTL_MS) } },
    data: { status: CallStatus.MISSED, endedAt: now },
  });
  return terminateCallsAndCollectMedia(tx,
    { ...partyScope, status: CallStatus.ACTIVE, lastActivityAt: { lte: new Date(now.getTime() - ACTIVE_CALL_ACTIVITY_TTL_MS) } },
    { status: CallStatus.ENDED, endedAt: now },
  );
}

function matchesRequestedProfile(
  candidate: { languages: string[]; interests: string[] },
  preferences: MatchPreferences,
): boolean {
  return (!preferences.languages.length || preferences.languages.some((language) => candidate.languages.includes(language)))
    && (!preferences.interests.length || preferences.interests.some((interest) => candidate.interests.includes(interest)));
}

function isDiscoveryPreferenceCompatible(
  first: { gender: "MALE" | "FEMALE" | "OTHER" | null; discoveryPreference: "WOMEN" | "MEN" | "EVERYONE" | null } | null,
  second: { gender: "MALE" | "FEMALE" | "OTHER" | null; discoveryPreference: "WOMEN" | "MEN" | "EVERYONE" | null } | null,
): boolean {
  if (!first || !second) return false;
  return preferenceAllows(first.gender, first.discoveryPreference, second.gender)
    && preferenceAllows(second.gender, second.discoveryPreference, first.gender);
}

function preferenceAllows(
  ownGender: "MALE" | "FEMALE" | "OTHER" | null,
  preference: "WOMEN" | "MEN" | "EVERYONE" | null,
  targetGender: "MALE" | "FEMALE" | "OTHER" | null,
): boolean {
  if (preference === "EVERYONE") return true;
  if (preference === "WOMEN") return targetGender === "FEMALE";
  if (preference === "MEN") return targetGender === "MALE";
  if (ownGender === "MALE") return targetGender === "FEMALE";
  if (ownGender === "FEMALE") return targetGender === "MALE";
  return ownGender === null;
}

async function isEligibleCandidate(
  tx: Prisma.TransactionClient,
  candidateId: string,
  availableSince: Date,
  preferences: MatchPreferences,
  now = new Date(),
) {
  return tx.user.findFirst({
    where: {
      id: candidateId,
      status: "ACTIVE",
      dateOfBirth: { lte: adultBirthdateCutoff(now) },
      ...instantCallPresenceFilter(now),
      lastSeenAt: { gt: availableSince },
      ...randomReceiverModeAvailability(preferences.mode, now),
      initiatedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
      receivedCalls: { none: { status: { in: ENGAGED_CALL_STATUSES } } },
      ...(preferences.languages.length ? { languages: { hasSome: preferences.languages } } : {}),
      ...(preferences.interests.length ? { interests: { hasSome: preferences.interests } } : {}),
    },
    select: { id: true, waitingCallLeaseId: true, waitingCallMode: true, waitingCallExpiresAt: true },
  });
}

async function isCurrentCallEligible(
  tx: Prisma.TransactionClient,
  userId: string,
  mode: "AUDIO" | "VIDEO",
  now = new Date(),
  waitingOptIn = false,
): Promise<boolean> {
  return Boolean(await tx.user.findFirst({
    where: {
      id: userId,
      status: "ACTIVE",
      dateOfBirth: { lte: adultBirthdateCutoff(now) },
      ...instantCallPresenceFilter(now),
      lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) },
      ...(waitingOptIn ? { acceptedPrivacyAt: { not: null }, offlineSinceAt: null } : callModeAvailability(mode)),
    },
    select: { id: true },
  }));
}

function adultBirthdateCutoff(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
}

export function callModeAvailability(mode: "AUDIO" | "VIDEO"): Prisma.UserWhereInput {
  return mode === "AUDIO" ? { audioCallsEnabled: true } : { videoCallsEnabled: true };
}

/** A live waiting lease overrides only random incoming mode; ordinary direct
 * calls and saved preferences never use this filter. Combine via AND to retain
 * the surrounding online-presence OR predicate. Expiry automatically restores
 * the saved preferences, even on crash or logout. */
export function randomReceiverModeAvailability(mode: "AUDIO" | "VIDEO", now: Date): Prisma.UserWhereInput {
  return { AND: [{ OR: [
    { waitingCallLeaseId: { not: null }, waitingCallMode: mode, waitingCallExpiresAt: { gt: now }, acceptedPrivacyAt: { not: null }, offlineSinceAt: null },
    { AND: [{ OR: [{ waitingCallExpiresAt: null }, { waitingCallExpiresAt: { lte: now } }] }, callModeAvailability(mode)] },
  ] }] };
}
async function isWaitingPresenceEligible(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<boolean> {
  return Boolean(await tx.user.findFirst({ where: {
    id: userId, status: "ACTIVE", dateOfBirth: { lte: adultBirthdateCutoff(now) },
    ...instantCallPresenceFilter(now), lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) },
    acceptedPrivacyAt: { not: null }, offlineSinceAt: null,
  }, select: { id: true } }));
}
