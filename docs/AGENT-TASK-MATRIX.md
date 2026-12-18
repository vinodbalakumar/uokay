# Agent task matrix

| Workstream | Owner | File boundary | Status | Current task |
|---|---|---|---|---|
| Integration, architecture, infrastructure, docs | Primary | Root config, packages/contracts, compose, docs | Active | Monorepo, shared API contracts, UOkay-only local services, traceability |
| Backend and database | API agent | `apps/api/**` | Active | Auth, profiles, discovery, local match/call lifecycle, safety, admin read APIs |
| Mobile application | Mobile agent | `apps/mobile/**` | Active | Expo screens and responsive call/discovery journeys |
| Admin portal | Admin agent | `apps/admin/**` | Active | Admin login and responsive moderation/operations views |
| RTC/payment integrations | Deferred | Adapter boundaries | Planned | Local simulations only until provider approval/credentials |
| Independent security/QA review | Primary after integration | Cross-cutting | Pending | Review integrated code and run scoped verification |

Primary ownership rules: root owns the lockfile and shared contracts; API agent owns migrations; each app agent owns its app folder. Agents do not modify global tools or other repositories.
