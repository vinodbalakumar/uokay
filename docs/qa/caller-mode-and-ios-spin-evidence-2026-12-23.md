# Direct-call caller mode and iOS Spin repeat QA — 2026-12-23

## Native evidence (existing private QA build 614ea429; Android emulator + iOS 17.5 simulator)

- Direct video caller iOS → Android: outgoing ringing, incoming exact QA peer, acceptance on both devices, local signaling-only notice and RECORDING OFF, then hang-up/Call Complete on both. Accepted signaling duration 1m 37s; not verified media time.
- Reverse direct audio Android → iOS: initial outgoing action did not ring because Android caller had its own Audio availability disabled. With explicit owner approval, only the designated QA caller's Audio availability was temporarily enabled; exact peer then rang. iOS initial Accept tap did not transition, retry did; both showed accepted/local-signaling-only/recording-off. Android ended and both Call Complete views showed 33s accepted signaling duration. No rating submitted. UI wallet balances unchanged on both; no actual media or billing proven. Android's original call preference was to be restored by its QA operator.
- Both call screens initially clipped the end control; the separate published pinned-control fix is not included in this patch and still requires a fresh build retest. The grouped button label also needed a selector that saw the icon-plus-label group in the older build.
- On iOS, repeat Watch Video from 1/10 completed and 9 remaining (two available QA spins displayed, regular wheel zero) failed immediately without a user Close tap. Native media log recorded HTTP 401 from the private video endpoint, AVFoundation/NSURLErrorDomain -1013. UI showed “Video closed before completion. No spin was added.” Counts unchanged; no spin claim, paid purchase, recording, location or real value involved. The separate repeat-playback fix must be retested on a fresh signed-in build. Do not bypass private authorization.

## Candidate UI scope

The server requires the initiator's own mode preference and the target's current availability. Align all visible direct-call affordances with that existing rule: Home, Connect and Nearby cards, person profile, Recents/Favourites, creator/Spotlight introductions and QA Moments. The in-app call action also fails before permission prompts and API requests with an accurate Call Settings message if the caller's mode is off. Audio-only and Video-only are independent, and live room joins are not changed.

Native retest: using only agreed QA accounts, turn off Audio while keeping Video enabled, verify Audio disabled in all applicable direct entry points and Video still available for an eligible peer, then restore the prior preference. Confirm no request/permission prompt for the disabled mode. UI/source tests do not prove media connection; run separate approved RTC test.

## Source verification

- Complete mobile source tests: 263/263 passed. TypeScript lint/typecheck (`tsc --noEmit`) passed against this worktree’s exact contracts. Fresh Android/iOS visual verification remains pending.
