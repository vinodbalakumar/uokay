# Premium Spin QA checklist

- [x] Reward slices and target rotation derive from the backend configuration and claim receipt.
- [x] The fixed pointer stays outside the rotating wheel. The accessible label names configured rewards.
- [x] Zero reward remains calm. The displayed result and balance use the server claim status.
- [x] Pending free-spin claim keys persist and are reused after an interrupted request.
- [x] Service tests cover server-selected rewards, idempotent replay, zero-credit outcomes, and ledger crediting.
- [x] Responsive viewport, geometry, target angle, accessibility, and retry behavior have focused tests.
- [x] Watch Video reflects server QA eligibility; spin purchase actions have been removed. No fake ad completion or payment is offered.
- [x] Disposable PostgreSQL HTTP verification passed on PostgreSQL 18 in an isolated loopback container. The fixture seeded one synthetic active user and demo reward configuration, then verified OTP sign-in, authenticated status, first claim, idempotent replay, and history over HTTP. The container and synthetic database were removed after verification.
- [ ] Native playback, screenshots, and recording are pending.
- [ ] Real rewarded-ad provider and paid-chance policy review are external release blockers.

Local checks used the Windows isolated worktree. No native Android/iOS build was run.
