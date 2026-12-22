# Recents and Favourites API

All routes below require the existing user bearer token. Ownership is derived from the authenticated subject; callers cannot supply an owner ID.

## Call history

Direct calls and random-match reservations require both accounts to be active adults, have a heartbeat within five minutes, allow the requested call mode, and have call-eligible presence. The backend repeats checks under row locks during candidate reservation and checks both participants again before accepting a ringing call.

`GET /calls?page=1&limit=20` returns the authenticated user's call sessions, ordered newest first, with pagination metadata. Each item retains its unique call ID, incoming/outgoing direction, call mode and persisted status. `connectedDurationSeconds` is `floor((endedAt - startedAt) / 1000)` when both persisted timestamps exist, otherwise `null`. `startedAt` is set when the call is accepted. `interactionAllowed` is false if either participant blocked the other; mobile controls must remain disabled for those history records. Call records are not grouped or deduplicated by participant.

Statuses include `QUEUED`, `RINGING`, `ACTIVE`, `ENDED`, `CANCELLED`, `DECLINED`, `MISSED` and `FAILED`. A receiver can decline a ringing session with `POST /calls/:id/decline`. The API records `MISSED` when a recipient-bound ringing call passes its ring TTL. Unpaired queued requests remain `CANCELLED` on expiry. `FAILED` is reserved in the API contract but has no authoritative media-provider failure event wired to it yet.

## Favourites

- `GET /favourites` returns `{ data: { items, notifyWhenOnline } }`. Each item uses the existing profile contract, including avatar fallback metadata, authoritative presence, and audio/video preferences. Inactive or either-direction blocked targets are omitted.
- `PUT /favourites/:userId` adds one favourite and returns its target ID and creation timestamp. Duplicate owner/target pairs are rejected by a database unique constraint and returned as `409 ALREADY_FAVOURITE`.
- `DELETE /favourites/:userId` removes only the authenticated owner's relationship and returns `{ removed: true }`.
- `PUT /favourites/notification-preference` accepts `{ "enabled": boolean }`, stores the owner preference and returns its value. The database default is `false`.

Mobile keeps one in-memory `FavouritesStore` per active authenticated account and reconciles after mutations by re-reading the canonical API list. A duplicate `PUT` response (`409 ALREADY_FAVOURITE`) is represented as already-added, and `DELETE` of an absent relationship is represented as already-removed. Offline call history uses encrypted platform SecureStore with a 30-row, account-tagged cache; it contains call facts and participant ID/nickname only. Cached participant profiles are reconstructed offline with no avatar, availability or call controls. Session sign-out clears the cache, and OTP verification for another account clears the previous account's cache.

Blocking uses existing `POST /safety/blocks/:userId` and `DELETE /safety/blocks/:userId` routes. A successful block cancels active/ringing calls, removes favourites in both directions, and remains visible in the existing blocked-account list. Reports use `POST /safety/reports` and remain in the existing admin moderation data model.

## Favourite availability notifications

When the server's authenticated heartbeat atomically observes a stale/disconnected user becoming available, or the owner explicitly changes their presence back to `ONLINE`, it creates a `FAVOURITE_AVAILABLE` notification in the existing `notifications` table. The transaction requires the favourite user to be active, freshly seen within five minutes, explicitly visible as `ONLINE`, and not busy. Only active owners with the default-off preference enabled and a current favourite relationship are recipients. Either-direction blocks exclude a recipient. A 30-minute per-owner/per-favourite cooldown prevents connection flaps from producing repeated items.

The existing notification row is the in-app outbox/delivery record. `sourceUserId` supports cooldown checks; a unique `dedupeKey` makes event inserts idempotent. The Notifications screen lets a user open the Favourites tab from an availability item. This branch does not configure OS notification permission, APNs/FCM, remote push, or native push deep links because the repository has no push provider or device-token registration infrastructure. Items appear when the app refreshes its existing in-app notifications feed.

## Data and delivery boundary

Migrations `20261221130000_recents_favourites` and `20261222130000_favourite_online_notifications` are additive. They add the default-off preference, private favourites relation, new call statuses, notification source reference and unique delivery key. Existing call and notification records are retained. The full 46-migration chain was applied only to an empty ephemeral local PostgreSQL 18 container for integration testing; no shared or live database was used.

The repository has no configured remote push provider or native device-token registration. In-app transition detection and durable deduplicated/cooldown notification records use the existing authenticated heartbeat and notifications feed; no external notification is sent.
