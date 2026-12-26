export const CALL_LISTEN_AUDIT_RUNTIME_READY = false;
export const CALL_LISTEN_AUDIT_NOTICE_VERSION = "1";
export const CALL_LISTEN_AUDIT_PURPOSE = "Allow the assigned safety administrator to listen to audio in this specific call. No recording, camera, screen, microphone, or messaging for the administrator.";
export const CALL_LISTEN_AUDIT_TTL_MS = 120_000;
export type ListenAuditState = "PENDING" | "CONSENTED" | "DECLINED" | "REVOKED" | "EXPIRED" | "CALL_ENDED" | "CASE_CLOSED" | "SESSION_INVALID";
export const isOpenAuditState = (state: ListenAuditState) => state === "PENDING" || state === "CONSENTED";
export type CallScope = { id: string; initiatorId: string; receiverId: string | null; status: string; provider: string; startedAt: Date | null; endedAt: Date | null; adultParticipants: boolean };
export type ReportScope = { id: string; reporterId: string; subjectId: string; status: string; category: string; createdAt: Date };
export type AuditRequest = { id: string; callId: string; reportId: string; adminId: string; initiatorId: string; receiverId: string; state: ListenAuditState; noticeVersion: string; createdAt: Date; expiresAt: Date };
export type AuditAffirmation = { requestId: string; userId: string; sessionId: string; noticeVersion: string; indicatorAcknowledged: boolean; affirmedAt: Date; activeSession: boolean };

export function eligibleAuditCase(call: CallScope | null, report: ReportScope | null, now: Date): boolean {
  if (!call || !report || !call.receiverId || call.initiatorId === call.receiverId || !call.adultParticipants ||
      call.status !== "ACTIVE" || call.provider !== "LIVEKIT_LOCAL" || !call.startedAt || call.endedAt ||
      (report.status !== "OPEN" && report.status !== "REVIEWING") || report.category === "UNDERAGE") return false;
  // No reuse of an old unrelated safety report to monitor a new call.
  return report.createdAt >= call.startedAt && report.createdAt <= now &&
    ((report.reporterId === call.initiatorId && report.subjectId === call.receiverId) ||
     (report.reporterId === call.receiverId && report.subjectId === call.initiatorId));
}

export function reconcileListenAudit(input: { request: AuditRequest; call: CallScope | null; report: ReportScope | null; assignedAdminActive: boolean; affirmations: AuditAffirmation[]; now: Date }): ListenAuditState {
  const { request: r, call, report, now, affirmations } = input;
  if (!isOpenAuditState(r.state)) return r.state;
  if (!call || call.id !== r.callId || call.status !== "ACTIVE" || call.endedAt ||
      call.initiatorId !== r.initiatorId || call.receiverId !== r.receiverId || !call.adultParticipants || call.provider !== "LIVEKIT_LOCAL") return "CALL_ENDED";
  if (!input.assignedAdminActive || !report || report.id !== r.reportId || !eligibleAuditCase(call, report, now)) return "CASE_CLOSED";
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(r.createdAt.getTime()) || !Number.isFinite(r.expiresAt.getTime()) ||
      r.createdAt > now || r.expiresAt <= now || r.expiresAt.getTime() - r.createdAt.getTime() > CALL_LISTEN_AUDIT_TTL_MS) return "EXPIRED";
  if (r.noticeVersion !== CALL_LISTEN_AUDIT_NOTICE_VERSION || affirmations.length > 2 || new Set(affirmations.map(a=>a.userId)).size !== affirmations.length ||
      affirmations.some(a=>a.requestId!==r.id || ![r.initiatorId,r.receiverId].includes(a.userId) || !a.sessionId || !a.activeSession ||
        !a.indicatorAcknowledged || a.noticeVersion !== r.noticeVersion || !Number.isFinite(a.affirmedAt.getTime()) || a.affirmedAt < r.createdAt || a.affirmedAt > now)) return "SESSION_INVALID";
  if (affirmations.length === 2) return "CONSENTED";
  return r.state === "CONSENTED" ? "SESSION_INVALID" : "PENDING";
}

/** Even paired consent never authorizes media by itself. Capability proof needs
 * server-side audio-only selection, zero publication/video/data and verified
 * immediate removal on revoke, with both participants' visible indicator. */
export function canListenToAuditAudio(input: {
  runtimeReady: boolean; state: ListenAuditState; adminId: string; assignedAdminId: string; adminRole: string;
  providerAudioOnlyEnforced: boolean; providerNoPublishEnforced: boolean; providerNoVideoSubscribeEnforced: boolean;
  providerNoDataEnforced: boolean; providerImmediateRemovalProven: boolean; participantIndicatorsProven: boolean;
}): boolean {
  return CALL_LISTEN_AUDIT_RUNTIME_READY && input.runtimeReady && input.state === "CONSENTED" && input.adminRole === "ADMIN" &&
    !!input.adminId && input.adminId === input.assignedAdminId && input.providerAudioOnlyEnforced && input.providerNoPublishEnforced &&
    input.providerNoVideoSubscribeEnforced && input.providerNoDataEnforced && input.providerImmediateRemovalProven && input.participantIndicatorsProven;
}
