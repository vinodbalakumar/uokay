# Blocked accounts

**Status:** Local implementation; account IDs are the only stable link to a blocked profile. No personal contact information is returned by the block-list API.

## Data and access

Blocking uses the existing `UserBlock` row (`blockerId`, `blockedId`, optional private `reason`, and `createdAt`); it does not require a migration. All reads and deletions are scoped to the authenticated caller's `blockerId`. The list projection contains exactly `id`, `nickname`, `avatarUrl`, `bio`, `languages`, `interests`, and `blockedAt`. It omits phone, date of birth, block reason, account status, and session data.

## API contract

### `GET /api/v1/safety/blocks`

Requires a member bearer token. Returns the caller's block rows newest first:

```json
{
  "data": [
    {
      "id": "<blocked-user-uuid>",
      "nickname": "Member",
      "avatarUrl": null,
      "bio": null,
      "languages": ["English"],
      "interests": ["Music"],
      "blockedAt": "2026-12-12T10:00:00.000Z"
    }
  ]
}
```

An account sees an empty list when it has no blocks. Rows belonging to another blocker are never returned.

### `DELETE /api/v1/safety/blocks/:userId`

Requires a member bearer token and a UUID path parameter. Deletes only the row where both `blockerId` is the current caller and `blockedId` matches `userId`. Returns `{ "data": { "unblocked": true } }` whether or not that row existed, so retries are idempotent and cannot delete another member's block relationship.

After removal, future discovery and contact can resume under the ordinary eligibility, friendship, and account rules. A call or room session already ended by the original block is not restored by unblocking.

## Mobile behavior

Settings links to a private Blocked accounts screen. It shows loading, retryable error, empty, list, and in-progress unblock states. Each row offers an accessible Unblock action and asks for confirmation. The confirmation explains that the member may appear in discovery and that future contact is available; successful completion shows the same outcome. The list changes only after the server confirms the delete. An API failure retains the row and displays a retryable error.

## Verification

- `SafetyService` tests verify the owner-scoped Prisma filter, exact safe projection, blocked date, owner-scoped delete predicate, and successful idempotent delete when no row exists.
- The local integration smoke checks the response fields do not expose phone data, a second member sees no first-member block rows, a cross-owner delete cannot remove the owner's block, repeat unblock succeeds, and conversation sending resumes after removal.
- Authenticated device/browser visual review remains required for release readiness.
