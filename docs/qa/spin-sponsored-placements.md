# Spin sponsored placements (private QA only)

The Spin screen has two independent sponsored placements, immediately above and below Watch Video. They use authenticated first-party content only and collapse completely without an eligible active campaign. The internal video analytics fixture is not treated as a banner campaign.

No active banner has been configured, and nothing is published by merging this source. This implementation supports **text-only** sponsored banners; no commercial creative upload, image hosting, external destination, impression/click tracking, reward, invoice, payment, or billable view is implemented or enabled. The existing Watch Video/Spin accounting is independent.

An authorized operator may configure private QA only after campaign wording and rights have been approved. The API must have `NODE_ENV=development`, `QA_SPIN_SIMULATION_ENABLED=true` and the separate default-off `QA_SPIN_SPONSORED_BANNERS_ENABLED=true`. The private server setting `QA_SPIN_SPONSORED_BANNERS_JSON` is a JSON array with at most two explicitly approved, active campaigns with fields:
- placement: `ABOVE_VIDEO` or `BELOW_VIDEO` (unique each)
- campaignId: opaque campaign identifier, 1–64 ASCII letters/numbers/hyphens/underscores
- advertiser, headline, description: approved bounded plain text (64/90/160 characters)
- approved and active: both true; startsAt and expiresAt: explicit UTC schedule

No sample content, customer record, external URL or secret is checked in. Missing, disabled, future, expired, malformed or duplicate placement content is hidden. The authenticated no-store endpoint is `GET /api/v1/spin/qa/sponsored-banners`. It returns only currently eligible metadata for active allowlisted consenting QA accounts; production is disabled regardless of configuration. Mobile reads only in a QA ads build, removes content on expiry, session change, background or fetch failure, and clearly marks it Sponsored / QA only.

Native visual test with approved private creative and both placements, and production commercial publication, remain separate approval and verification gates.

Future image artwork must extend the contract with an opaque owned asset identity, approved MIME/size/hash and authenticated first-party asset retrieval; verify eligibility, schedule and exact bytes server-side, and use the existing protected media pattern on mobile. No arbitrary URL, remote pixel or unapproved third-party image may be accepted. No artwork asset was supplied or activated in this change; current approved slots are text-only.
