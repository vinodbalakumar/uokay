# Home discovery layout and data rules

**Updated:** 2026-12-18

## Layout

The Home screen keeps the original UOkay logo, UCoin balance, Settings, Spin & Win, people discovery, room categories, creator-category link and five-tab navigation in that order.

People cards are rendered by a horizontal virtualized list. Card width is bounded to 160–180 dp, and the portrait is 100 dp high. The list does not have a fixed minimum height; card height follows its name, language and action content. This removes the old combination of a 238 dp FlatList minimum, a 232 dp card minimum and a 128 dp portrait, which reserved excess vertical space even when the card content was smaller.

Room categories use one horizontal row of same-sized 100 × 108 dp tiles. The Celebrity Connect row links to the existing creator room category. It does not advertise a creator as live based only on approval status.

## Presence and actions

`UserProfile.presence` is authoritative. AVAILABLE profiles may show only the audio/video actions enabled on their profile. BUSY, OFFLINE and UNKNOWN profiles never show call actions. Offline discovery fallback clears call availability and both call capability flags; status remains gray and the card action is profile-only.

The API tries active, call-free profiles first, then busy profiles, and returns offline profiles only through the explicit fallback path. Results are deduplicated before rendering. No client-side timer promotes an unknown or stale profile to online.

While Home or Connect is foregrounded, discovery is quietly refreshed every 15 seconds so presence changes made by other members appear without re-entering the screen. A separate `offlineSinceAt` transition timestamp preserves the real graceful-disconnect time without changing the last heartbeat. For abrupt process termination, the offline time is derived from the five-minute heartbeat expiry. A reconnect refreshes the member heartbeat and clears the transition timestamp; status then appears online in the next discovery refresh. Offline cards show elapsed time when the API can determine it.

The foreground `GET /api/v1/me` response is merged into the signed-in session so the member's own Profile presence label and color update too. Client heartbeat and disconnect requests share a serialized queue: a delayed background disconnect cannot overwrite a later reconnect heartbeat. The API stays authoritative; discovery does not infer online state on the client.

## Profile image fallback

Rendering order is uploaded photo, persisted `defaultAvatar.assetKey`, then a category-specific vector portrait. The catalog contains 25 FEMALE, 25 MALE and one NEUTRAL avatar assignment. The API preserves an active assignment matching the account's stored gender and only replaces it when missing, inactive or inconsistent. Other gender values map to the neutral avatar. Uploaded photos and existing avatar IDs are not overwritten by the catalog migration.

## Data limits

Public profiles now include an optional, member-controlled `locationName` (city or region). Members can type it or tap “Use current location” in Language Preference; the app requests foreground location only on that tap, reverse-geocodes the coordinates, and persists only the chosen locality label. Coordinates are never sent to or stored by the API. Discovery and Home render the saved location below languages; unset locations stay omitted. Location is descriptive only and does not claim proximity or drive matching. Creator discovery still does not establish live broadcast state or viewer count, so Home uses the creator-category link instead of fabricated LIVE creator cards.

## Validation boundary

Mobile TypeScript typechecking passed, and the current Android and iOS Metro bundles returned HTTP 200 with the presence changes. An Android emulator is attached and the current bundle launches to Welcome; presence rendering on Profile still needs an authenticated account. The iOS JavaScript bundle is confirmed, but iOS simulator/device rendering and phone/tablet screenshot comparison are not verified in this run.
