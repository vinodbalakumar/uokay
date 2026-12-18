# Celebrity Connect (local MVP)

## Data sources and routes

- `GET /api/v1/creators/discover?limit=N` returns only admin-approved creator applications for active adult accounts. It excludes the current user and either-direction block relationships and orders profiles by the API's authoritative presence state.
- Creator discovery includes only public profile fields, a server-derived `isFollowing` flag, and a live room only when the creator is connected to a configured LiveKit room and has an active microphone or camera track. Viewer counts come from connected LiveKit participants, excluding the host; the media label comes from the host's currently published camera track. Database membership counts are not used as live viewer counts.
- `POST /api/v1/creators/live` starts or resumes an approved creator's local broadcast with a selected audio or video mode. The API requires `RTC_PROVIDER=livekit-local`, verifies the application and adult active account, and rejects unapproved hosts. Viewers join through the room membership endpoint and receive subscribe-only LiveKit grants. Creator hosts can publish microphone and camera tracks; other room publishers cannot publish video.
- `POST /api/v1/creators/:id/follow` requires an approved, active adult creator and no block in either direction. The `(followerId, creatorId)` primary key makes follow idempotent.
- `DELETE /api/v1/creators/:id/follow` is idempotent.
- The mobile `CelebrityConnectScreen` reads these APIs, displays server presence and verified LiveKit viewer counts, only renders call choices that are enabled and available, and offers follow/unfollow. Join Live opens the existing room membership flow and native LiveKit media view. Approved creators can start audio-only or video broadcasts from Creator & Host.

## Database

Migration `20261216140000_creator_follows_and_sessions` adds `creator_follows` with UUID follower/creator foreign keys, `createdAt`, a composite primary key, cascading deletes, a self-follow check, and `(creatorId, createdAt)` index. It does not alter or backfill user data.

Migration `20261217120000_creator_live_media_mode` adds nullable `live_rooms.mediaMode` using the existing `CallMode` enum. Only `CELEBRITY_LIVE` rooms set this field; it controls whether the creator host token can publish a camera track. It does not change existing room rows. Applied to local system PostgreSQL on 2026-12-17; production was not touched.

## Safety and limits

Creator applications are not identity verification. No verified badge is returned or displayed from these APIs. Live broadcasts are local-development functionality and require a configured LiveKit server plus a native UOkay development build; Expo Go cannot publish or receive native media. Rooms without a connected host media track remain absent from discovery, with a short 90-second startup grace for initial media connection. No recording, paid interaction, pricing, or payout is implemented. Viewer counts are a point-in-time LiveKit snapshot refreshed when discovery is requested; there is no background polling or claimed real-time count guarantee.
