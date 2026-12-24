# Private QA Spin video timestamp correction

## Incident and scope

An iOS Simulator played the private approved clip through its natural end;
the backend refused completion even after a retry more than four minutes later.
A read-only inspection of that exact QA account's latest private attempt found
its stored grant time approximately 6h54m in the future; expiry remained exactly
15 minutes after the erroneous grant. PostgreSQL session timezone was
America/Phoenix, and the Node/DB clocks agreed within milliseconds. No completed
receipt, provider verification or media analytics marker was present. No DB
records, clocks, or rewards were changed by diagnosis.

The existing epoch readback correctly exposed the error: Prisma Date writes
had interpreted UTC timestamps as session-local time. The private video grant,
expiry, cancellation, supersession and attempt cap now use explicit PostgreSQL
timestamp expressions. The 160-second minimum uses the database clock and
stored grant epoch, not device time. Future-dated legacy attempts are rejected
and a fresh legitimate Watch Video supersedes them; they cannot be redeemed.
The iOS full download also checks open grant ownership and timestamps in SQL.
The rolling 10-view cap and idempotent single receipt remain unchanged.

QA only, no live credit/cash-out or real billing. A fresh private QA video test
on the updated deployed API is required; do not manually credit the failed
attempt. Real advertiser reports remain nonbillable.
