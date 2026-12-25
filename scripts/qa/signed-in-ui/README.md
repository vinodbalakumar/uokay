# Signed-in mobile UI regression

These Maestro flows exercise the installed UOkay app through its native UI on Android and iOS. They reuse the app's current data (`clearState: false`); they do not enter credentials, request an OTP, reset app data, or mutate the user's location preferences. Run `first-run-welcome.yaml` on a fresh signed-out QA install, then run `signed-in-home-profile-spin.yaml` with an already signed-in QA session. The first flow verifies direct Welcome navigation, with no permission screen or permission grants. OS prompts occur only on an intended call or explicit optional location choice. The second opens Profile Settings and inspects location controls without changing them, then opens Spin and Win and checks that the legacy plural label `Test Spins` is absent.

## Run on Android (Windows)

Prerequisites: a current QA binary containing these test identifiers, a running Android QA emulator or attached test device, an already signed-in QA session, and the Maestro CLI installed locally. From the repository root:

```powershell
maestro test .maestro/flows/signed-in-home-profile-spin.yaml
```

For a fresh QA installation, run the non-destructive primer flow first:

```powershell
maestro test .maestro/flows/first-run-welcome.yaml
```

Do not use `maestro --clear-state` or any flow that enters an account or OTP. The flow uses the installed app package `com.uokay.app`.

## Run on iOS (Mac)

Prerequisites: a current QA binary containing these test identifiers, a booted iOS simulator with the app installed, an already signed-in QA session, and the Maestro CLI installed locally. From the repository root on the Mac:

```sh
maestro test .maestro/flows/signed-in-home-profile-spin.yaml
```

For a fresh QA installation, run the non-destructive primer flow first:

```sh
maestro test .maestro/flows/first-run-welcome.yaml
```

Maestro selects the connected platform runtime. Do not clear app data or enter an account/OTP. No iOS runtime was available from the Windows source environment, so this flow must be run by the parent on the Mac after the next binaries are ready.

## Checks and limits

The flows assert the one-time primer offers independent location, microphone, and camera actions with a `Not now` option, and that skipping leaves the primer; unit tests cover cold install, skip persistence/relaunch, existing sessions sharing the install-level state, permission accept/deny and settings-blocked results, and storage failure. The signed-in flow asserts that Home is reachable, the optional location setup prompt is absent, Profile Settings is reachable from the signed-in profile, location visibility and manual location controls remain present, navigation returns to Home, and Spin and Win opens without the `Test Spins` label. Stable React Native `testID` selectors are the machine-readable contracts.

The device flows have not been executed because this source task must not interact with the parent's pending Android/iOS runtimes. Native permission acceptance/denial dialogs need platform QA runs in a disposable install; unit tests exercise their result mapping without opening device settings. Rewarded-ad asset playback, normal completion, interruption, server view counts, and the ten-per-day cap are intentionally not asserted here: those need the separate video change and an approved QA ad/backend fixture. Do not treat native ad playback or reward/cap behavior as covered by this flow.

## Button and responsive checks

`apps/mobile/tests/button-sizing.test.mjs` checks shared source contracts: a 44-point minimum touch target, a 48-point standard button height, paired audio/video controls using the same token, and responsive layout calculations for phone/tablet widths and enlarged text. It is a source/layout assertion; it does not measure rendered native bounds. The Maestro flow verifies native visibility and accessibility selectors for Spin actions and both Random call choices, but does not assert pixel dimensions. Confirm actual bounds, clipping, and text scaling on Android phone/tablet and iOS phone/iPad after the active call/recording changes are integrated and fresh binaries are approved.
