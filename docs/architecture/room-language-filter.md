# Live room language filter

`GET /api/v1/rooms` accepts an optional `language` query value from 2 to 32 non-whitespace characters. The API compares it case-insensitively with the persisted `LiveRoom.language` field and returns only live rooms. Existing active-account and block-visibility checks still apply, and the endpoint remains capped at 50 rooms. Empty, too-short, too-long, or malformed values fail DTO validation with HTTP 400.

The mobile Group screen offers All languages, English, Hindi, and Telugu choices. The user selects an option and applies it; All omits the query parameter. A selected value is sent URL-encoded. The selected and applied filter state remains in the screen state while navigating to a room and back.

Room language remains a free-text creation field. The fixed mobile choices are only filters; they do not validate room creation or define language fluency. No topic/host-rating filter is provided because those fields do not exist in the model. Room responses remain `LOCAL_SIMULATION`; filtering does not create media or request device permissions.

## Verification

- `apps/api/src/rooms.service.spec.ts`: case-insensitive field constraint, no-filter path, existing blocking rule.
- `apps/mobile/tests/room-filters.test.mjs`: empty filter, trimming, and URL encoding.
- `pnpm test:integration`: matching room is included; a different language is excluded; a one-character language is rejected.
