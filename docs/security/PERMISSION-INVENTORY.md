# Permission inventory

The identifiers below are documentation IDs, not runtime permission strings. Runtime enforcement is implemented by `UserAuthGuard`, `AdminAuthGuard`, service-level owner/participant checks, and `canReadAdminResource` / admin write-policy helpers.

| Permission ID | Capability | Principal / scope | Enforcement evidence | Status |
|---|---|---|---|---|
| PERM-AUTH-001 | Request or verify local OTP | Anonymous, local-only | `AuthController`, `AuthService`; DTO validation and in-memory rate limit | Local simulation |
| PERM-AUTH-002 | Rotate refresh session | Holder of refresh token | `AuthService.refresh` hashes, conditionally revokes old session, creates replacement | Implemented; replay tested |
| PERM-AUTH-003 | Revoke current session | Authenticated owner of session | `UserAuthGuard` + `AuthService.logout` | Implemented |
| PERM-MEMBER-001 | Read/update own profile | Authenticated member, `sub` from token | `ProfileController`; `ProfileService` | Implemented |
| PERM-MEMBER-002 | Export/delete own account | Authenticated member only | `AccountPrivacyService` receives token subject; deletion runs serializably | Implemented; integration tested |
| PERM-DISCOVERY-001 | Read recommended profiles | Authenticated active member; safe peer DTO | `DiscoveryController` / `DiscoveryService` | Implemented; local smoke |
| PERM-CALL-001 | Match, view, accept, end, cancel own calls | Authenticated initiator/receiver; call participant check | `CallsService` | Local simulation; lifecycle smoke |
| PERM-SAFETY-001 | Submit report | Authenticated reporter; cannot report self | `SafetyService.report` | Implemented; local smoke |
| PERM-SAFETY-002 | Block/unblock and list own blocks | Authenticated blocker; list and delete scoped to blocker ID | `SafetyService` | Implemented; `API-018` |
| PERM-SOCIAL-001 | Manage own friend requests and conversations | Authenticated sender/receiver; accepted, active, unblocked pair required for chat | `SocialService` ownership and pair checks | Implemented; local smoke |
| PERM-ROOM-001 | Use room, chat, game and gift resources | Authenticated active participant; host actions check host role; gifts require both active members | `RoomsService`, `RoomChatService`, `RoomGamesService`, `WalletService` | Simulated room/media; local tests/smoke |
| PERM-NOTIF-001 | Read/mark own notifications | Authenticated notification owner | `NotificationsService` uses token subject in every query | Implemented; cross-owner denial tested |
| PERM-WALLET-001 | Read own demo wallet / receive one local grant | Authenticated active account; grant only development | `WalletService`; serializable ledger writes | DEMO_UCOINS only; no cash value |
| PERM-ADMIN-001 | Read admin operational resources | Active admin role; resource-level matrix | `AdminAuthGuard`, `canReadAdminResource`, `AdminController` | `API-019` and unit tests |
| PERM-ADMIN-002 | Decide creator or safety-report state | ADMIN or MODERATOR | `canReviewCreator`, `canReviewSafetyReports`; serializable, audited transitions | Local integration tested |
| PERM-ADMIN-003 | Suspend/reactivate member | ADMIN or MODERATOR; cannot change deletion-pending account | `canManageUserAccess`; revokes sessions on suspension and audits | Local integration tested |

## Unimplemented permissions and access controls

- No independent age/identity-verification permission exists; age is self-declared.
- No creator KYC, beneficiary, earnings, withdrawal, or payout permission exists.
- No payment, refund, reconciliation, feature-flag, settings, support-ticket, or appeal route exists in the current API.
- Admin MFA, least-privilege permission customization, time-bound elevation, and production access certification are **Not specified / Review required**.
