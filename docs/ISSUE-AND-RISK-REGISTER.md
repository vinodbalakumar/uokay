# Issue and risk register

**Updated:** 2026-12-13

| ID | Category | Description | Impact | Likelihood | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|---|
| R-001 | Adult safety | Age is checked on the server against a self-declared DOB, but the age claim is not independently verified | Critical | Medium | Server-side DOB rule, deny under-18, persist consent, and complete provider/legal review of age assurance before public onboarding | API/Product | Open |
| R-002 | Abuse/moderation | Matching strangers creates harassment and urgent escalation needs | High | High | Immediate block/report, moderation queue, policy and human operations before public launch | Product/API | Open |
| R-003 | Video privacy | Face visibility, recording, screenshot and platform capture protections are OS/device dependent | High | Medium | No guarantee claims; permission flow; device-specific verification before release | Mobile | Open |
| R-004 | Financial integrity | Credits/gifts/payouts can create double-spend, refund, reconciliation, or legal risks | Critical | Medium | Keep real money disabled; immutable ledger and idempotency before any sandbox/live path | API/Payments | Open |
| R-005 | Privacy | Phone, DOB, identity, messages and call metadata are sensitive | High | Medium | Minimize collection, redact logs, deletion/retention design, security review | All | Open |
| R-006 | External providers | RTC, messaging, payments, push, storage, and verification lack credentials | High | High | Use visibly local adapters; no false claims of provider verification | Integration | Open |
| R-007 | Local environment | System PostgreSQL is shared with other local services | Medium | Medium | UOkay connects only to its approved `uokay` database; do not inspect or alter other databases. PostgreSQL runs as a system service, not in Docker Compose | DevOps | Isolated locally |
| R-008 | Repository | Public GitHub repository is empty at implementation start | Medium | Certain | Build on local `develop`, then push verified commits to the existing origin | Primary | Open |
| R-009 | Operations | Local backup and restore rehearsal validates one isolated UOkay container, but there is no off-host retention or production recovery target | High | Medium | Repeat rehearsal as schema changes; design protected off-host backups and recovery objectives before release readiness | DevOps | Mitigated locally; production open |
| R-010 | Messaging privacy | Direct messages are stored as plain text in local PostgreSQL; production retention and encryption design are not set | High | Medium | Keep local-only; define encryption, retention, deletion, and abuse handling before external onboarding | API/Product | Open |

| Issue ID | Severity | Module | Description | Reproduction | Root cause | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| None recorded yet | — | — | No integrated defect has been triaged | — | — | — | — | — |
