# Mobile touch targets and permission-safe QA — 2026-12-23

## Evidence and scope

- Actual prior native QA found a Random call chooser Cancel action partially covered by the system edge (roughly 26 dp visible) and compact native Profile switches (roughly 27 dp/pt). The permission primer's corrected controls already measured 48 points on iOS 17.5. This work addresses the separate chooser and preference rows; fresh native verification of this source change remains pending.
- The signed-in iOS Profile screen rendered; its Location row was below the viewport. The original assertion failed without scrolling. The corrected flow explicitly scrolls before accessing Location and checks the selector only, without starting calls or changing settings.
- On an isolated QA iPhone simulator, Maestro 2.14.0 `launchApp` ran its default all-permissions behavior even with `clearState: false`. The previous permission values were already granted by an earlier Maestro run, so the session cannot be called clean permission-denied QA. The suite was halted on discovery. No call or sensor action was requested by the flow. Explicit permission baseline verification remains required; do not assume the app primer reflects the OS state.

## Candidate source changes

- Random call chooser lives in a dedicated component. Modal-local safe-area bounds, a bounded scrollable body, a separate pinned Cancel footer and 48-point target tokens preserve reachable dismissal and both existing Audio/Video choices. The existing parent match guards and pricing display remain in place.
- Profile preference row exposes one accessible switch with a 64-point minimum row target; its native switch is decorative to prevent duplicate activation/announcements. Existing draft state and Save logic stay unchanged.
- All local navigation/primer flows avoid Maestro `launchApp`; the Android performance runner rejects new launch/permission commands. Prelaunch the exact authorized QA device without system permission changes. First-run permission flow is restricted to a disposable fixture and explicitly approved skip.

## Required actual verification before release

- Fresh Android and iOS builds on dedicated QA devices with explicit permission-state baseline. Verify actual rendered Cancel and preference-row bounds ≥48 dp/pt and safe-area clearance at default/narrow landscape, large text and tablet widths. Confirm Cancel closes the chooser without a call or debit; scroll body to both modes and settings if disabled.
- Verify Profile Location row via scrolling, full-row toggle accessibility role and visual state; use disposable fixture for toggling, and ensure one activation per tap, no nested duplicate focus, no save until explicitly requested. Existing signed-in smoke reads controls only.
- Verify app OS permission values before and after safe navigation. Do not run Maestro's launch command. Re-run source tests, typecheck, Android/iOS native navigation and performance checks; source tests alone do not prove dimensions, rendering, or sensor behavior.

## Candidate source checks

- Mobile source suite: 251/251 passed. TypeScript lint/typecheck (both package scripts run `tsc --noEmit`) passed. Native QA of the new candidate is intentionally pending.
