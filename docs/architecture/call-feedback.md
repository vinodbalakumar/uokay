# Call completion and feedback

## Mobile flow

When a call ends with a participant and a valid start time, the call screen shows a summary using the server's start and end timestamps. If either timestamp is missing or invalid, it displays “Duration unavailable.” The summary has Continue and Skip feedback actions. No UCoin charge is shown because calls are not currently billed.

The feedback form supports a 1–5 star rating, up to six fixed tags and an optional private note of at most 500 characters. The note is submitted to UOkay and is never returned to the other call participant. The form also links to the existing report and block actions. Users can skip feedback. A saved response is loaded from the API and cannot be replaced; identical network retries return the saved response.

## API contract

Both endpoints require a bearer-authenticated user who participated in the call, and only terminal calls are eligible.

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/v1/calls/:id/feedback` | None | `{ data: CallFeedback \| null }` |
| POST | `/api/v1/calls/:id/feedback` | `{ rating: 1..5, tags?: CallFeedbackTag[], privateComment?: string }` | `{ data: CallFeedback }` |

`tags` accepts unique members of `CALL_FEEDBACK_TAGS`; `privateComment` is optional, trimmed before storage, and capped at 500 characters. The recipient is resolved from the other call participant, never accepted from the client. A unique `(callSessionId, authorId)` constraint prevents duplicate ratings. A changed repeat returns `CALL_FEEDBACK_ALREADY_SUBMITTED`; nonparticipant, missing, nonterminal, and participant-less sessions have explicit errors.

## Storage

Migration `20261217000000_call_feedback` adds `call_feedback` with UUID foreign keys to `call_sessions` and `users`, integer rating constrained to 1–5, PostgreSQL enum tags, optional `VARCHAR(500)` private comment, UTC timestamp, unique call/author index, and recipient/created index. Foreign keys cascade on account or call deletion. It has been applied to the local system database so feedback can persist; it does not enable real-money call billing.

Private notes are not exposed in creator, participant, history, or public profile responses. A dedicated moderation/support review workflow and retention policy are not implemented.
