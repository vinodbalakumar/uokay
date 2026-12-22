# Connect page integration

`ConnectScreen` is a mobile presentation layer over the app's existing authenticated discovery and call flows. It does not own a second user store, presence service, wallet, or call API.

## Data and actions

- Profiles come from `getRecommended` through the current `loadProfiles` and `loadMoreProfiles` functions. API ranking is preserved among users with the same availability, and available users are shown first.
- Profile presence, call preferences, approved city text, languages, interests, and fallback avatar are taken from `UserProfile`. The visible call controls are hints; the existing call API remains authoritative for eligibility and blocks.
- The discovery service excludes the viewer, inactive accounts, accounts younger than 18, and blocked pairs in either direction. It returns available profiles first, followed by busy profiles, and only returns offline profiles to fill a short page. It does not use location as a discovery filter. The profile DTO exposes the approved `locationName`, not phone numbers or precise coordinates.
- Audio/video permissions are requested before direct or random calls. Random matching is bounded to 30 seconds. If the user cancels while the request is in flight, a late returned call is cancelled or ended through the existing call endpoints.
- The existing random-match service reserves calls in a transaction, locks participants, and rechecks adult age, presence, call mode, active call state, gender preferences, and mutual block restrictions.
- The Connect Spin & Win entry opens the existing Spin screen and uses backend `SpinStatus` for the available/free-spin message. Home's banner is not changed by this worktree.
- The displayed balance comes from authenticated `GET /wallet`. It is a persisted ledger balance (credits less debits) scoped to the signed-in account, but its contract is explicitly `DEMO_UCOINS`, simulated, non-purchasable, and non-redeemable. The UI labels it as demo and opens the existing wallet screen.

## Shared favourites integration

`App.tsx` subscribes to the shared `useFavouritesStore(session)` singleton and loads it when Connect opens. It passes `favouriteIds` and `onToggleFavourite` to `ConnectScreen`; the callback uses `favouritesStore.add` / `remove`, which call the shared `getFavourites`, `addFavourite`, and `removeFavourite` API functions and refresh the canonical server list. The Recents screen uses the same store, so favourites stay private to the authenticated owner and synchronize between both tabs. No separate service, state store, or schema is used.

## Verification

Mobile typecheck, mobile tests, and the shared favourites/call service tests pass in the integrated worktree. Simulator/device layouts, production-backed pagination, and on-device media permissions still need verification in the coordinated integration build.
