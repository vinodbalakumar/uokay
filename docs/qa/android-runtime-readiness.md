# Android Runtime QA Readiness

Checked 2026-12-17 on the local Windows development host.

## Environment

- Android Studio is installed at `C:\Program Files\Android\Android Studio\bin\studio64.exe`.
- Android SDK is installed at `C:\Users\HP\AppData\Local\Android\Sdk` with platform tools, emulator, API 36 platform/build tools, and a Google APIs x86_64 image.
- A `UOkayPixel7` Android 16 emulator was created and reached the online ADB state (`emulator-5554`).
- Android SDK paths were supplied only to the build process; machine-wide environment settings were not changed.
- `LongPathsEnabled` is `0` on this host.

## Native build and visual verification

- The Expo Android JS export succeeds, but that is not native runtime verification.
- Clean Expo prebuild and `assembleDebug` were retried with the existing repo exposed at the short `C:\uokay` junction and pnpm's virtual store at `C:\pn`. This fixed the DateTimePicker codegen drive-root mismatch and regenerated CMake paths against the short store.
- CMake configuration completes, but Ninja still fails compiling `RNCSafeAreaViewShadowNode.cpp.o` with `Filename longer than 260 characters`. The final attempt moved staging to `C:\uokay\.cxx` and redirected the Safe Area Context Gradle build directory, but CMake still resolved its source through the long `C:\pn\react-native-safe-area-cont_<hash>\...` path. `CMAKE_OBJECT_PATH_MAX=160` also did not resolve Ninja's limit.
- No APK was installed and no app screen was captured. Do not claim Android visual acceptance until the native build can complete and the app is inspected on-device.
- `LongPathsEnabled` remains `0`; no machine-wide setting or tracked project build configuration was changed. A temporary `C:\uokay` junction still points to the repo because policy blocked removal of the alias, not its target. The temporary Gradle init script is restored and is not used automatically.
- The repeated built-in image generation call failed with a network error, so the avatar catalog still has 10 female and 10 male portraits plus one legacy neutral vector.

## Evidence location

Store future Android screenshots under `docs/qa/screenshots/android/` after a successful native build, install, and app launch. Expo JS export, typecheck, lint, and unit tests remain separate evidence and do not substitute for rendered-device review.
