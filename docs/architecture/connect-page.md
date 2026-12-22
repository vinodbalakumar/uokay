# Connect page integration

`ConnectScreen` is a mobile presentation layer over the app's existing authenticated discovery and call flows. It does not own a second user store, presence service, wallet, or call API.

## Data and actions

- Profiles come from `getRecommended` through the current `loadProfiles` and `loadMoreProfiles` functions. API ranking is preserved among users with the same availability, and available users are shown first.
- Profile presence, call preferences, approved city text, languages, interests, and fallback avatar are taken from `UserProfile`. The visible call controls are hints; the existing call API remains authoritative for eligibility and blocks.
- Audio/video permissions are requested before direct or random calls. Random matching is bounded to 30 seconds. If the user cancels while the request is in flight, a late returned call is cancelled or ended through the existing call endpoints.
- The Connect Spin & Win entry opens the existing Spin screen and uses backend `SpinStatus` for the available/free-spin message. Home's banner is not changed by this worktree.
- The displayed UCoin value comes from the existing wallet response, which currently identifies itself as `DEMO_UCOINS`, non-purchasable and non-redeemable. The UI labels this as a demo balance and opens the existing wallet screen.

## Shared work dependency

The heart control accepts the shared favourites state and mutation callback. The current `origin/develop` base does not yet contain the Recents → Favourites client integration, so the app wiring is intentionally left pending that shared change. Use `getFavourites`, `addFavourite`, `removeFavourite`, and the owner-private shared store when integrating; do not add another service or schema. Until the shared dependency is merged, the heart control is disabled and announces that favourites are unavailable.

## Verification

The mobile TypeScript check and Connect profile-state tests cover call availability ordering and responsive column selection. Simulator/device layouts, live backend pagination, favorites persistence, and media permissions still need verification in the coordinated integration build.
