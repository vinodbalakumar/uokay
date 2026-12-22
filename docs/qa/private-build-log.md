# Private QA build log

This file records a private simulator build only. It does not record a mobile store release or backend deployment.

## iOS simulator build

- Exact source: `97cf79f6d89093cb6f7bdeb3c6e8008e0db5c321`.
- Version `0.1.0 (1)`, arm64 Simulator, minimum iOS 16.4.
- Built Dec 21, 2026 at 21:28:47 MST (Dec 22 at 04:28:47 UTC).
- ZIP size: 27,467,138 bytes. SHA-256: `65901dd6ec5dd62ca917c9e6fc5fdcc3022ccd64c766a5b4acab026de8c6ad0c`.
- Private Library archive: `libfile_0fbb0fab875481918483564d3864eb15`.
- Signature and ZIP integrity passed; configured HTTPS domain was checked. An iPhone 12 Simulator on iOS 17.5 was erased, the build installed, and Welcome opened at 21:31 MST. Welcome screenshot was captured at 21:38 MST and stored privately as `libfile_17f4a3225ce0819186d78a5b5c836365`.
- No authenticated screens, real push, or real call were verified. This build did not include a backend deployment.

## Source workflow

Windows commits and pushes the reviewed candidate to `origin/develop`, then verifies the remote SHA. Mac only pulls `origin/develop` and builds that exact commit. Do not transfer source bundles or edit source on Mac.
