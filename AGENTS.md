# UOkay repository guidance

UOkay is an adult-only (18+) social audio/video product for India-first launch, with international support planned. Keep development local and original. Do not copy FRND branding, assets, source code, or private APIs.

## Engineering boundaries

- Work only in this repository. Do not access sibling projects.
- Keep `main` production-only; integrate development work on `develop`.
- Never enable production deployment, real payments, real payouts, public distribution, call recording, or production customer onboarding.
- Use local adapters where third-party credentials are unavailable; label simulations clearly in code, UI, and docs.
- Never commit `.env`, credentials, real personal data, or payment secrets.
- Keep financial changes ledger-backed and transactional. Do not represent simulated credits as money.
- Face visibility and screenshot/recording controls must fail safely and must not claim OS guarantees that the platform does not provide.
- Favor complete, tested vertical slices over disconnected placeholder screens.

## Repository layout

- `apps/mobile`: Expo / React Native client.
- `apps/api`: NestJS API and background services.
- `apps/admin`: responsive React administration portal.
- `packages/contracts`: shared API contracts.
- `docs`: product, architecture, operations, feature status, risks, and evidence.

Root scripts own dependency installation and the pnpm lockfile. Avoid changing another app's files unless explicitly coordinating an integration change.

## Windows Android build lifecycle
Use one reusable managed canonical short-path stage and one build at a time. Never accumulate full stages. Verify signed APKs, package, ABI, endpoint, signature, SHA-256 and retain required artifacts, checksums and QA report outside the disposable worktree. Audit exact paths, git registration, active jobs, dirty/unmerged work, junctions, unique output and dependency use before retiring only the disposable stage. Preserve canonical repository, active work, approved backups, databases/volumes, rollback images, SDK/AVD and shared caches. Do not follow reparse points into shared data. Measure actual C: free space before/after cleanup; stop if unsafe. The current runner does not enforce retention/cleanup automatically.
