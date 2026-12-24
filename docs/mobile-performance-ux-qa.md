# Mobile performance and interaction QA

This is a repeatable local QA plan for the signed-in UOkay user path. The numbers below are **provisional acceptance targets**, not measurements from a device. Record device model, OS, refresh rate, app build artifact SHA, source commit, and whether the session used a disposable QA account with every run.

## Safety and scope

- Run only after the device owner releases the exact test device for QA. The Windows runner requires the device serial and `-DeviceReleasedForQA`.
- Use an existing authorized QA session for navigation only. Prelaunch the app on the exact authorized device, then run flows without `launchApp`, `clearState`, or permission commands. They visit Home, Connect, UOkay/Nearby, and Recents/Favourites. They do not submit forms, clear data, sign out, accept permissions, start calls, claim spins, unlock Moments, or mutate account data.
- **Permission safety:** Maestro 2.14.0 `launchApp` was observed implicitly granting app OS permissions even with `clearState: false`. Never use it for these flows. Use already-open Home (or owner-approved `adb`/`simctl` launch without permission changes). Verify actual app OS permission state before and after tests; the primer’s “Optional” labels alone do not prove OS permission state.
- The current iOS optional permission primer can cover Home on the signed-in QA session. The flow deliberately does not dismiss it or grant permissions. The owner must decide how that existing session should pass the primer before running the flow. Do not reuse the signed-in session for first-run testing; use an isolated disposable simulator/account.
- The runner records app process PSS and Maestro scenario wall time. Its wall time includes accessibility automation and network waits; it is not a screen-transition timing measurement. Use native frame tools for jank. Never interpret source tests or this checklist as device measurements.
- Keep reports under the OS temp directory. Do not add artifacts to the mobile app bundle or use paid cloud testing.

## Suggested targets

Establish an idle, warmed baseline from three samples taken about two seconds apart, then run ten safe navigation cycles. Compare the median baseline with the final three samples.

| Measure | Provisional target |
| --- | --- |
| Warm screen transition after a tab tap | p95 at or below 500 ms, excluding server-backed loading |
| Control response | Correct screen/action visible within 300 ms for local navigation; network results measured separately |
| Android frame pacing at 60 Hz | Fewer than 5% of transition frames over 16.7 ms and no repeated frame over 100 ms |
| iOS frame pacing | No repeated hitches over 100 ms; inspect Animation Hitches and report hitch time/rate at the simulator refresh rate |
| Android idle memory | Provisional PSS ceiling 400 MiB after warm-up; revise after recording a stable baseline on the target device |
| Navigation memory growth | Final median no more than 10% or 40 MiB above warm baseline, whichever is larger; no monotonic growth across the last five cycles |
| Startup | On a disposable fixture only: cold-start p95 ≤ 3 s and warm-start p95 ≤ 1.5 s to the first interactive Home view, excluding authentication/network readiness |
| Clickability and accessibility | Every visible primary action works on a center tap; same-role controls have at least 48 dp/pt actual hit bounds; no clipped labels at default and large text |

Treat these as targets until repeated device measurements establish realistic per-device baselines. Compare the same device, OS build, refresh rate, app artifact, account fixture, and network. Avoid treating PSS/RSS as directly comparable across Android and iOS.

## Source checks

Run from the repository root:

```powershell
corepack pnpm --filter @uokay/mobile test
corepack pnpm --filter @uokay/mobile typecheck
```

These checks validate source behavior and types. They do not measure rendering, memory, startup, touch geometry, or native transitions.

## Android device run

After confirming the installed package belongs to the release noted in the run record, use the explicit idle QA serial. The script refuses to run without the release switch or an already running app and rejects Maestro launch/permission commands. It does not run `pm clear`, `force-stop`, or a permission command.

```powershell
adb devices -l
.\tools\mobile-ux-qa\run-android-navigation.ps1 `
  -AndroidSerial "<released QA serial>" `
  -BuildLabel "62f5ae3 / <artifact SHA>" `
  -DeviceReleasedForQA `
  -Runs 10
```

The output includes three warmed baseline PSS samples, per-cycle PSS and wall time, a baseline/final median summary, app `versionCode`/`versionName`, raw `dumpsys gfxinfo ... framestats`, and Maestro logs. The build label is run metadata, not proof that the installed binary contains that source commit. Verify the package/version against the build record before attributing results.

For the frame report, compare `dumpsys gfxinfo <package> framestats` timestamps for the interval around each flow. Keep raw output and derive jank using the device refresh interval; do not compare 60 Hz and 120 Hz against one threshold. For cold/warm startup timing, use Android Studio Profiler or Perfetto on a disposable test fixture and record first interactive Home separately from process launch. Do not force-stop or restart the existing signed-in session to create a cold-start sample.

## iOS Simulator run

Use the owner-selected Xcode path and exact booted simulator UDID. Check the installed package container and build metadata before running any flow. Do not erase, reset, sign out, grant permissions, or touch the simulator while it is in use.

```bash
export DEVELOPER_DIR="$HOME/Applications/Xcode.app/Contents/Developer"
xcrun simctl list devices booted
xcrun simctl get_app_container <UDID> com.uokay.app app
# If approved and not already foregrounded, launch directly without changing permissions:
xcrun simctl launch <UDID> com.uokay.app
maestro --device <UDID> test .maestro/flows/performance-navigation-smoke.yaml
```

Measure process RSS as indicative simulator-host data only; record the PID and sample it with `ps -o pid,rss,etime,comm -p <PID>`. For frame hitches, use Instruments **Animation Hitches** against the same simulator and preserve the trace with the run metadata. Do not claim this as a physical-device measurement.
For cold/warm launch timing use Instruments **App Launch** on a disposable simulator fixture. Keep launch-to-first-interactive-Home separate from login/network waits. Do not terminate the existing signed-in simulator session to manufacture a cold-start sample.

## Actual geometry and screen verification

Maestro navigation taps and screen assertions verify that the existing controls can be activated and that the expected destination appears. They do not prove minimum hit-box size. On each agreed phone/tablet size and OS, inspect the rendered accessibility frame in Accessibility Inspector (iOS) or the platform UI hierarchy/inspection tooling (Android); record actual dp/pt bounds for the Recents/Favourites tabs, nearby filters, profile card actions, and primary navigation tabs. Verify large text, rotation, safe areas, and that labels remain visible. Record any manual interaction separately from automated results.

## Current limitations

- No performance, memory, transition, hit-box, or layout measurement is reported until the exact device build is released and this run is performed.
- First-run permission coverage is separate and requires a disposable session. Existing-session primer behavior is an owner decision; this flow never accepts a prompt.
- Server-backed loading time and media calls are outside this safe navigation smoke test.
