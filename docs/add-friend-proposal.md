# Mutual Add Friend proposal • awaiting scope approval

This is a design proposal only. Preserve existing favourites as private, one-way bookmarks. Never create friendships from favourites, follows, calls, gifts, unlocked Moments or historical interactions.

## Proposed model

- Keep one canonical pair of distinct active adult user IDs with a unique unordered pair key. Record requester, recipient, request ID, version, status and timestamps. Retain a limited audit trail under an approved retention policy.
- Add Friend sends a pending request after checking privacy settings, bidirectional blocks, eligibility, rate limits and cooldown. The recipient alone can accept or decline. The sender can cancel. A reciprocal request opens the pending invitation for explicit acceptance.
- Accept atomically creates the mutual relationship. Either side can remove it. Block cancels pending requests and removes friendship. Unblock restores neither. Deactivation hides relationships pending an agreed deletion policy.
- Enforce access on the server, serialize concurrent transitions, reject stale request IDs and make retries idempotent. Use generic unavailable responses for blocked or private users. Do not reveal who declined, precise location, favourites or contact details.
- Start with incoming, outgoing and accepted lists plus accessible controls for accept, decline, cancel, remove, report and block. Friendship grants no call, messaging, premium media, pricing or presence privileges by default.

## Decisions for owner review

Confirm where invitations appear, who may send them, expiration and repeat-request limits, notification preferences, deletion timelines and whether friends receive any additional permissions. Confirm terminology alongside Nearby Friends and existing friend lists. Test simultaneous requests, acceptance racing a block, replay, removal, privacy and unchanged favourites before any launch.
