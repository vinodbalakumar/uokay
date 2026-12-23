# Spin & Win

## Scope and availability

Spin & Win is a free, local-development promotional flow. It awards non-purchasable `DEMO_UCOINS`, which have no cash value, cannot be redeemed, and cannot be converted to creator payouts. Claims are enabled only outside production. A user can claim one daily spin per configured cooldown (24 hours by default); zero-credit outcomes are valid and consume the same cooldown.

The free source is `DAILY_FREE`; the additive server-verified `REWARDED_AD` lifecycle is described in [rewarded ad verification](../qa/spin-rewarded-ad-verification.md). No native ad SDK or provider configuration is enabled. Referrals, login streaks, campaigns, paid spins and non-coin rewards remain unavailable.

## Screens and components

| ID | UI state | Implementation |
| --- | --- | --- |
| SW-01 | Home Spin & Win banner | `MiniSpinWheel`, gift/coin art, server eligibility and cooldown in `apps/mobile/App.tsx` |
| SW-02 | Spin available | `SpinWinScreen` hero, UCoin balance, configured wheel, actual odds and Spin Now action |
| SW-03 | Wheel spinning | `SpinRewardWheel`, five rotations over 4.5 seconds, stopping on the authorized reward ID |
| SW-04 | Positive reward | Receipt result, updated ledger balance and history action |
| SW-05 | Better Luck Next Time | Zero UCoins, friendly return copy, unchanged balance |
| SW-06 | Cooldown | Dimmed configured wheel, server-derived countdown and disabled spin action |
| SW-07 | Extra ad spin | Not available; no provider or server verification path is configured |
| SW-08 | Referral spins | Not available; no referral attribution or qualified-reward path exists |
| SW-09 | History | Paginated `FlatList`, refresh, loading/empty/error/retry states |
| SW-10 | Transaction details | Claim detail sheet using the selected history record |
| SW-11 | Rules and odds | Information sheet and the configured odds shown beside the wheel |
| SW-12 | Loading and recovery | Status errors and a retry action live on the Spin screen; the Home banner always opens the feature rather than remaining on a Retry action. A pending claim idempotency key is stored per user in Expo SecureStore and retried after reopening |

The wheel is drawn with `react-native-svg`; no wheel or animation dependency was added. Visual segments are equal-sized; Prizes & Rules separately discloses each actual configured probability. The server-selected reward ID controls the final target. Reward display name, color, and order come from the API. The submitted fixed SVG was used as visual direction; the app builds a dynamic vector wheel so it cannot display outcomes or probabilities that differ from the server configuration.

## API contracts

- `GET /api/v1/spin` returns eligibility, next-spin timestamp, configuration version, current configured rewards, claim (when returned by an execute/replay request), ledger balance, and the simulation marker.
- `POST /api/v1/spin/claim` takes only an idempotency key. It does not accept client reward, amount, probability, or eligibility values.
- `GET /api/v1/spin/history?page=&limit=` returns the signed-in user's paginated claims.
- `GET /api/v1/admin/spin/config`, `PATCH /api/v1/admin/spin/config`, and `GET /api/v1/admin/spin/claims` provide the existing local admin configuration and claim log. Config changes are ADMIN-only and disabled in production.

Shared response types live in `packages/contracts/src/index.ts`. Reward outcomes include a stable option ID, credits, basis-point weight, display name, validated hex color, and display order. Claim/history records include reward ID (nullable for old records), configuration version, source (`DAILY_FREE` or verified `REWARDED_AD`), status (`COMPLETED`), claim ID, credits, and timestamp.

## Reward selection and transaction handling

`SpinService` validates the enabled reward weights total exactly 10,000 basis points and rejects negative credits, invalid weights, or unusable cooldowns. The server uses `node:crypto` `randomInt` to select the weighted outcome. It locks the user row to serialize concurrent daily claims and holds a shared configuration-row lock during selection. Claim creation and positive ledger credit commit in the same PostgreSQL transaction.

Every claim, including a zero-credit result, records a unique `(userId, idempotencyKey)` and the selected reward/configuration version. Retrying the same key returns the same result. A positive reward adds one `CREDIT` entry with reason `SPIN_REWARD` and the claim ID as reference. A zero result creates no ledger entry and does not alter balance, but does consume the cooldown. The client persists the pending idempotency key before submitting and retires it after a confirmed server response. After an uncertain request, recovery uses the same key and source; the server prevents duplicate credits.

## Database and configuration

Existing tables are reused:

| Table | Fields relevant to Spin & Win |
| --- | --- |
| `spin_reward_configs` | singleton `id`, enabled flag, cooldown hours, configuration version, update time |
| `spin_reward_options` | option UUID, config ID, non-negative credits, 1–10,000 weight, display name, hex color, unique display order |
| `spin_claims` | claim UUID, user ID, unique per-user idempotency key, credits >= 0, nullable reward UUID snapshot, configuration version, claim timestamp |
| `ledger_entries` | existing authoritative UCoin ledger; positive spin credits use `SPIN_REWARD` and the claim UUID reference |

Migration `20261216120000_spin_outcome_metadata_and_zero_rewards` is additive and applied to the system-installed PostgreSQL database `uokay` at `localhost:5432`. It adds option metadata and configuration/claim version snapshots, allows zero-credit claims/options, backfills legacy claim reward references where possible, and adds the Better Luck option. The checked-in initial distribution becomes 40% Better Luck, 30% 5 UCoins, 20% 10 UCoins, 8% 25 UCoins, and 2% 50 UCoins. Existing customized positive-outcome proportions are retained while rescaling to 60% total before adding the 40% no-win outcome.

The admin editor validates unique credits and option IDs, unique sort order, 10,000 total basis points when enabled, and display metadata. Updates preserve valid IDs, create IDs on the server for new options, increment configuration version, replace/update reward options, and record the before/after configuration in the existing admin audit log transaction.

## Activation, compliance, and limitations

There is no real payment, purchase, payout, cash prize, ad provider, referral program, campaign scheduler, daily-login streak, or external reward integration in this slice. The app must keep these unavailable. Before production activation, the product needs provider credentials/verification where relevant and a separate review of applicable store, advertising, privacy, and legal requirements. Technical implementation alone is not compliance approval.

## Verification

Run from the repository root:

```powershell
pnpm --filter @uokay/api db:deploy
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

Native emulator/device visual review remains required for exact layout, accessibility scaling, and restart behavior. This Windows host has no Android emulator/ADB or iOS simulator, so source tests and builds must not be reported as a substitute for those screenshots.
