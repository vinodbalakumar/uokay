# Creator applications and review

**Status:** Local application and moderation workflow; identity verification is not implemented

## Member flow

An authenticated member can read, submit, withdraw, and resubmit a creator application. The application contains only a public host name and a short introduction. Input requires a 2–80 character name and a 20–500 character introduction. There is one current application per account; a pending or approved application cannot be submitted again. A pending application can be withdrawn. A rejected or withdrawn application can be resubmitted.

## Admin review

ADMIN and MODERATOR accounts can approve or reject pending applications. The status transition and `AdminAuditLog` row are created in one serializable transaction. Conditional status update prevents a second reviewer from changing an already reviewed application. SUPPORT can read the creator queue but cannot change status. Review results appear in the creator queue and to the applicant.

## Data and safety boundaries

Creator approval is not identity verification and does not create a verified badge. The app does not accept KYC documents, bank or UPI beneficiary data, creator earnings, or withdrawal requests. Approved adult creators can start local LiveKit audio or video broadcasts when LiveKit is configured and the app uses a native UOkay development build; Expo Go cannot publish or receive native media. Discovery only shows a live badge when the host has a real connected LiveKit media track. No recording, paid interaction, or payout is implemented.

Audit metadata contains the prior and new application statuses, not the applicant introduction or other personal data. Admin audit records are readable from the protected `/admin/audit-logs` route.
