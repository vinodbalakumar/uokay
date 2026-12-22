# Connect page integration

`ConnectScreen` is a mobile presentation layer over the app's existing authenticated discovery and call flows. It does not own a second user store, presence service, wallet, or call API.

## Data and actions

- Profiles come from `getRecommended` through the current `loadProfiles` and `loadMoreProfiles` functions. API ranking is preserved among users with the same availability, and available users are shown first.
- Profile presence, call preferences, approved city text, languages, interests, and fallback avatar are taken from `UserProfile`. The visible call controls are hints; the existing call API remains authoritative for eligibility and blocks.
- The discovery service excludes the viewer, inactive accounts, accounts younger than 18, and blocked pairs in either direction. It returns available profiles first, followed by busy profiles, and only returns offline profiles to fill a short page. It does not use location as a discovery filter. The profile DTO exposes the approved `locationName`, not phone numbers or precise coordinates.
- Audio/video permissions are requested before direct or random calls. Random matching is bounded to 30 seconds. If the user cancels while the request is in flight, a late returned call is cancelled or ended through the existing call endpoints.
- The existing random-match service reserves calls in a transaction, locks participants, and rechecks presence, call mode, active call state, gender preferences, and mutual block restrictions. In this branch base, the call candidate eligibility query does not itself include the explicit adult date-of-birth cutoff that discovery does; the shared call-service owner should close that gap before release.
- The Connect Spin & Win entry opens the existing Spin screen and uses backend `SpinStatus` for the available/free-spin message. Home's banner is not changed by this worktree.
- The displayed balance comes from authenticated `GET /wallet`. It is a persisted ledger balance (credits less debits) scoped to the signed-in account, but its contract is explicitly `DEMO_UCOINS`, simulated, non-purchasable, and non-redeemable. The UI labels it as demo and opens the existing wallet screen.

## Shared work dependency

The heart control accepts the shared favourites state and mutation callback. The current `origin/develop` base does not yet contain the Recents → Favourites client integration, so the app wiring is intentionally left pending that shared change. Use `getFavourites`, `addFavourite`, `removeFavourite`, and the owner-private shared store when integrating; do not add another service or schema. Until the shared dependency is merged, the heart control is disabled and announces that favourites are unavailable.

## Verification

The mobile TypeScript check and Connect profile-state tests cover call availability ordering and responsive column selection. Simulator/device layouts, live backend pagination, favorites persistence, and media permissions still need verification in the coordinated integration build.
