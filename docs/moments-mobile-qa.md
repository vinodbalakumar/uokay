# Moments mobile handoff

The host owns navigation. In the existing UOkay middle tab keep Nearby Friends (testID uokay-nearby) independently usable. Only offer Moments (testID uokay-moments) when momentsQaEnabled is true and the signed-in QA session is available. On initial availability check call canShowMoments(session, signal) and hide the selector if it returns false. Mount the named MomentsScreen from apps/mobile/src/MomentsScreen.tsx only while selected, in a bounded flex view. Unmount on logout, tab change or block-list changes.

Pass session, onUnavailable (hide Moments and select Nearby), onBlocked (remove creator from host data and refresh), and optionally profiles and onCall. Supply only current permitted UserProfiles and route calls through the existing eligibility, pricing and confirmation flow. No inferred availability, nickname, avatar or coordinates. No changes to gifts, calls, discovery or favourites.

## QA checks

Use the disposable backend in feed-qa.md. Requires a dev client with EXPO_PUBLIC_MOMENTS_QA=synthetic and EXPO_PUBLIC_API_URL set to the same session API origin, either http://127.0.0.1:8080 or http://10.0.2.2:8080 with the actual port. Never point this at shared data. Use a dedicated disposable QA session. Test authentication must be provisioned separately. The client sends existing access tokens only, with no cross-origin fallback. On session expiry the host must supply a fresh session.

Run mobile typecheck, lint and tests. After host wiring, run the two .maestro/flows/moments-qa-*.yaml scenarios independently with the isolated fixtures described in their headers. Verify disabled selector, error/retry, offline call suppression and expired story removal manually. The API has no expiry timestamp or revocation events. The client refreshes every 30 seconds, clears media on background and unmount, and rechecks on subsequent requests. Already displayed content may remain until refresh. Bounded PNG responses require Content-Length and no-store. Verify native transport and image decoding on both platforms before rollout.

No upload, activation, paid wallet or payout support. Confirm release policy separately.
