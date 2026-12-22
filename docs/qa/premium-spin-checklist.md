# Premium Spin QA checklist

- [x] Reward slices and target rotation derive from the backend configuration and claim receipt.
- [x] The fixed pointer stays outside the rotating wheel. The accessible label names configured rewards.
- [x] Zero reward remains calm. The displayed result and balance use the server claim status.
- [x] Pending free-spin claim keys persist and are reused after an interrupted request.
- [x] Service tests cover server-selected rewards, idempotent replay, zero-credit outcomes, and ledger crediting.
- [x] Responsive viewport, geometry, target angle, accessibility, and retry behavior have focused tests.
- [x] Watch Ad and Buy Spins show unavailable states. No fake ad completion or payment is offered.
- [ ] Disposable PostgreSQL HTTP verification is incomplete. PostgreSQL 18 container and baseline migrations succeeded, and the local API started. The HTTP fixture failed at Prisma setup because the clean worktree has no generated Prisma client. Reusing the primary dirty checkout's generated client was not compatible for fixture creation, so the integration result is unverified. The disposable API and database were stopped and removed.
- [ ] Native playback, screenshots, and recording are pending.
- [ ] Real rewarded-ad provider and paid-chance policy review are external release blockers.

Local checks used the Windows isolated worktree. No native Android/iOS build was run.
