# Matrimony opt-in slice

## Scope

Matrimony is a separate, adult-only, opt-in feature. A normal UOkay profile is not discoverable here until its owner saves a Matrimony profile with `enabled=true` and an explicit consent timestamp. The feature uses existing account identity, persisted avatar, language preferences, safety blocks and direct-call eligibility.

**Current release state:** the feature is disabled by default with backend flag `MATRIMONY_ENABLED=false`. User and admin routes return `FEATURE_DISABLED`; Home has no Matrimony destination, and Profile shows only a disabled Coming Soon row. Do not enable the flag until the feature is approved. The additive local verification-workflow schema migration has been applied, but no requests are collected while the feature flag is off.

## PostgreSQL models

Migration `20261216130000_matrimony_opt_in` adds:

- `matrimony_profiles`: one row per member; opt-in/consent, introduction, relationship intent, city, education, profession, desired cities/languages/genders and age range. Age constraints require minimum 18, maximum not below minimum and maximum no greater than 100.
- `matrimony_interests`: one unique directional interest per member pair; status records pending, accepted, declined or withdrawn. An accepted interest is the recipient's explicit mutual-consent action.
- `matrimony_shortlists`: persisted private saves, unique per member and target.

All three tables reference `users` with cascade deletion. The migration creates indexes for opt-in discovery, incoming/outgoing requests, and saved profile lookup. It does not alter existing profile or financial rows.

## API

When `MATRIMONY_ENABLED=true`, the following routes require an authenticated user session. While the flag is off, both user and admin controllers reject requests with HTTP 503 `FEATURE_DISABLED`:

- `GET/PUT /api/v1/matrimony/profile`: read or save the caller's separate Matrimony profile. Publishing requires explicit consent, a city and a 20-character introduction; pause clears consent and removes the profile from discovery.
- `GET /api/v1/matrimony/discover`: returns at most 1,000 active, adult, opted-in, non-development-seed profiles after two-sided age, gender, location and language preference checks. Both directions of user blocks are excluded.
- `GET /api/v1/matrimony/interests`: paginated-by-cap (100) incoming and outgoing interest records.
- `POST /api/v1/matrimony/interests`: send an interest only to an active adult opted-in recipient; self, blocked, disabled and development-seed profiles are rejected.
- `POST /api/v1/matrimony/interests/:id/respond`: only the recipient can accept or decline a pending request. Repeated identical responses are idempotent; conflicting state transitions are rejected.
- `POST /api/v1/matrimony/interests/:id/introduction-call`: call mode is accepted only when this caller is a member of that exact accepted interest and both parties still have active, opted-in, adult Matrimony profiles. The API locks those profiles and then reuses the regular call service's user/session, online presence, audio/video preferences, busy-state, block and stale-session checks inside the same transaction.
- `GET /api/v1/matrimony/shortlist`, `POST /api/v1/matrimony/shortlist/:userId`, `PUT /api/v1/matrimony/shortlist/:userId`: view, add and remove private saved profiles. Targets must be discoverable and compatible.
- `GET/POST /api/v1/matrimony/verification`: read or request a local profile-review ticket. Requests require an adult, published, opted-in Matrimony profile. Repeating an open request is idempotent; a declined request can be resubmitted.
- `GET /api/v1/admin/matrimony/verification-requests`, `POST /api/v1/admin/matrimony/verification-requests/:id/review`: ADMIN-only local review queue and status update. Review outcomes are `REVIEWED` or `DECLINED`, use controlled reason codes, and are transactionally audited. This route is disabled in production mode.

No compatibility score is returned; only shared language and city-preference reasons are exposed. Responses contain public profile fields only; phone number and date of birth are excluded.

## Mobile screen

`apps/mobile/src/MatrimonyScreen.tsx` provides Discover, Shortlist, Interests and My Profile panels. It uses existing avatar art, language/localized text controls and APIs. Direct audio/video introductions appear only after an interest is accepted and the counterpart is available with the corresponding call preference; the existing call service revalidates eligibility. Report and Block actions use the shared account-safety APIs. My Profile can request and display the local profile-review ticket state.

The review request is an administrative workflow simulation only. It collects no identity documents, document numbers, biometrics or third-party identity data. `REVIEWED` means only that a local profile review was recorded; it never means identity verified and creates no verified badge. No identity provider or evidence-review procedure is configured. Identity assurance remains blocked pending an approved provider and policy.

Migration `20261216230000_matrimony_verification_workflow` is additive and has been applied to the local PostgreSQL database. It adds an empty review-request table only; it is not identity verification and does not establish verified status. Call feedback has a separate applied migration. Existing user data was not changed.

## Remaining work

This remains a foundational local slice. External identity verification, proof collection and verified badges are not implemented. Education/profession have no controlled catalog yet. Matrimony introduction calls are now server-gated by accepted interest; regular UOkay calls remain governed by their existing general call rules.
