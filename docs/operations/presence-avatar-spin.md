# Presence, avatars and Spin & Win operations

Presence heartbeats run every 30 seconds only while the mobile app is foregrounded. On background/inactive transitions, the client requests `POST /api/v1/me/presence/disconnect` unless a call is in progress. This records `offlineSinceAt` without clearing saved Online/Away/Do Not Disturb preferences. The next foreground `GET /api/v1/me` refreshes the heartbeat and returns the effective presence; the mobile client merges that response into the signed-in session, updating the member's own Profile badge and color. Heartbeat and disconnect requests use one client-side serialized queue so an earlier background request cannot overwrite a later reconnect. If the OS kills the process before the request runs, discovery's five-minute heartbeat TTL eventually marks the user Offline. Active call records continue to report Busy and are reconciled by the call lifecycle.

## Member presence

Members manage presence from a compact Profile row. **Online** is green; **Away** is amber; **Do not disturb** is red; **Appear offline** is gray; and an engaged call is **Busy** in crimson. Only Online and Busy with an eligible session are callable. Do not disturb and Appear offline block incoming calls and random matching; changing to either cancels queued and ringing sessions, while an active conversation remains intact. Appear offline also hides the member from online presence.

Away has a two-day preset and a custom local-time start/end schedule, bounded to the next 30 days. A future schedule remains online until its start; at the start it is excluded from discovery and calls, and ringing requests are cancelled when the call-state endpoint is next checked. At the end, effective presence returns to Online. The API rechecks presence inside call creation, queue pairing, and acceptance transactions, so a stale client cannot bypass the member's current choice. Admins can inspect a member's selected presence and schedule in Members; they do not override the member's preference.

The signed-in profile endpoint must include the member's active call relations before deriving presence. Missing call-state data means Unknown and must never be shown as Online. If another member's status appears stale, Home/Connect discovery polling refreshes at 15-second intervals while foregrounded. If the signed-in member's own label appears stale, verify the foreground `GET /api/v1/me` succeeds and its response is merged in mobile session state. For local development, make sure Metro and the API are reachable from the device; Android emulators can use `10.0.2.2` for host services, while physical phones need the computer's Wi-Fi address.

## Profile avatars

The public avatar catalogue is `GET /api/v1/master-data/avatars`. It returns active `avatar_master` records only. Each `assetKey` must match a bundled illustration key such as `uokay-avatar:female-01`; the mobile renderer resolves it through `apps/mobile/src/avatar-assets.ts`. Check that the catalogue ID, gender category, asset key, and bundled local image all agree. Do not pass an `assetKey` as an uploaded `avatarUrl`. The avatar picker saves `defaultAvatarId`; photo upload saves `avatarUrl`. When replacing an uploaded photo with an illustration, the picker asks before clearing the photo.

For local catalogue diagnosis, check the API health endpoint, then call the authenticated avatar catalogue from the app. Confirm there are active catalogue rows for the required categories and inspect the picker error state. A successful `/health` response checks PostgreSQL connectivity but does not prove the avatar catalogue has rows.

## Spin & Win retry state

The home banner opens Spin & Win. A status failure is shown on that screen with its API error and a retry action; it does not loop on the home banner. The mobile client calls authenticated `GET /api/v1/spin`; claim operations use `POST /api/v1/spin/claim` with a persisted idempotency key. A healthy `/health` endpoint only proves database connectivity. To troubleshoot a retry, verify the signed-in session, API origin/port, API logs for `/api/v1/spin`, migration status, the singleton `spin_reward_configs` row (`id = default`, enabled), and reward weights totaling 10,000 basis points. Do not bypass server eligibility or clear a pending claim key to hide a failed request.

The Admin > Spin & Win page configures rewards and reviews claims. Changes require the ADMIN role and are unavailable in production. Rewards remain promotional demo UCoins with no cash value.

## Navigation checks

The home header records Home as the return route for Wallet and Settings. Profile opens the same pages with Profile as the return route. If a new entry point is added, set the return route when opening the screen and use it for both the visible back button and Android hardware back. Do not route every Wallet or Settings back action to Profile.

The Home header keeps a visible gap between the UCoin control and Settings. Keep both controls independently accessible and retain a smaller but nonzero gap in the compact layout.
