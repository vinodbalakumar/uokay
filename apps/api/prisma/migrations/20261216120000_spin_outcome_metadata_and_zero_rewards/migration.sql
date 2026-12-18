BEGIN;

-- A no-win outcome is a completed daily spin with no wallet movement.
ALTER TABLE "spin_reward_options"
  DROP CONSTRAINT "spin_reward_options_credits_check",
  ADD CONSTRAINT "spin_reward_options_credits_check" CHECK ("credits" >= 0);
ALTER TABLE "spin_claims"
  DROP CONSTRAINT "spin_claims_credits_check",
  ADD CONSTRAINT "spin_claims_credits_check" CHECK ("credits" >= 0);

ALTER TABLE "spin_reward_configs"
  ADD COLUMN "configVersion" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT "spin_reward_configs_configVersion_check" CHECK ("configVersion" > 0);

ALTER TABLE "spin_reward_options"
  ADD COLUMN "displayName" VARCHAR(60) NOT NULL DEFAULT 'UCoins reward',
  ADD COLUMN "color" VARCHAR(7) NOT NULL DEFAULT '#EC008C',
  ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "spin_reward_options_displayName_check" CHECK (length(btrim("displayName")) BETWEEN 1 AND 60),
  ADD CONSTRAINT "spin_reward_options_color_check" CHECK ("color" ~ '^#[0-9A-Fa-f]{6}$'),
  ADD CONSTRAINT "spin_reward_options_sortOrder_check" CHECK ("sortOrder" >= 0);

ALTER TABLE "spin_claims"
  ADD COLUMN "rewardId" UUID,
  ADD COLUMN "configurationVersion" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT "spin_claims_configurationVersion_check" CHECK ("configurationVersion" > 0);

-- Attach existing claims to their configured reward where an unambiguous match exists.
UPDATE "spin_claims" AS claim
SET "rewardId" = reward."id"
FROM "spin_reward_options" AS reward
WHERE reward."configId" = 'default'
  AND reward."credits" = claim."credits";

-- Give existing options stable UI metadata and reserve 40% of the daily wheel for a no-win outcome.
UPDATE "spin_reward_options"
SET "displayName" = CASE
      WHEN "credits" = 0 THEN 'Better Luck Next Time'
      ELSE "credits"::TEXT || ' UCoins'
    END,
    "color" = CASE "credits"
      WHEN 0 THEN '#8B5CF6'
      WHEN 5 THEN '#EC008C'
      WHEN 10 THEN '#1683FF'
      WHEN 25 THEN '#F59E0B'
      WHEN 50 THEN '#22C55E'
      ELSE '#EC008C'
    END;
WITH ordered AS (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "configId" ORDER BY "credits", "id") - 1 AS order_number
  FROM "spin_reward_options"
)
UPDATE "spin_reward_options" AS option
SET "sortOrder" = ordered.order_number
FROM ordered
WHERE option."id" = ordered."id";

-- Give the checked-in defaults their requested odds. For a locally customized config,
-- preserve relative odds while allocating 4,000 basis points to Better Luck.
WITH seed_check AS (
  SELECT COUNT(*) = 4 AND BOOL_AND(
    ("credits" = 5 AND "weightBasisPoints" = 5000)
    OR ("credits" = 10 AND "weightBasisPoints" = 3000)
    OR ("credits" = 25 AND "weightBasisPoints" = 1500)
    OR ("credits" = 50 AND "weightBasisPoints" = 500)
  ) AS is_seeded_default
  FROM "spin_reward_options"
  WHERE "configId" = 'default'
), totals AS (
  SELECT "configId", SUM("weightBasisPoints")::NUMERIC AS total_weight
  FROM "spin_reward_options"
  GROUP BY "configId"
), raw AS (
  SELECT option."id", option."configId", option."credits",
    GREATEST(1, FLOOR(option."weightBasisPoints"::NUMERIC * 6000 / totals.total_weight)::INTEGER) AS base_weight,
    (option."weightBasisPoints"::NUMERIC * 6000 / totals.total_weight)
      - FLOOR(option."weightBasisPoints"::NUMERIC * 6000 / totals.total_weight) AS fractional,
    ROW_NUMBER() OVER (PARTITION BY option."configId"
      ORDER BY option."weightBasisPoints" DESC, option."credits" ASC, option."id") AS rank
  FROM "spin_reward_options" AS option
  JOIN totals ON totals."configId" = option."configId"
), ranked AS (
  SELECT raw.*, 6000 - SUM(base_weight) OVER (PARTITION BY "configId") AS remainder
  FROM raw
)
UPDATE "spin_reward_options" AS option
SET "weightBasisPoints" = CASE
  WHEN seed_check.is_seeded_default THEN CASE option."credits"
    WHEN 5 THEN 3000
    WHEN 10 THEN 2000
    WHEN 25 THEN 800
    WHEN 50 THEN 200
    ELSE ranked.base_weight
  END
  ELSE ranked.base_weight
    + CASE
        WHEN ranked.remainder > 0 AND ranked.rank <= ranked.remainder THEN 1
        WHEN ranked.remainder < 0 AND ranked.rank = 1 THEN ranked.remainder
        ELSE 0
      END
  END
FROM ranked CROSS JOIN seed_check
WHERE option."id" = ranked."id";

INSERT INTO "spin_reward_options"
  ("id", "configId", "credits", "weightBasisPoints", "displayName", "color", "sortOrder")
VALUES
  ('16f34c3a-9236-4dc7-89c0-7e348fa7a781', 'default', 0, 4000,
   'Better Luck Next Time', '#8B5CF6',
   (SELECT COALESCE(MAX("sortOrder"), -1) + 1 FROM "spin_reward_options" WHERE "configId" = 'default'))
ON CONFLICT ("configId", "credits") DO UPDATE
SET "weightBasisPoints" = EXCLUDED."weightBasisPoints",
    "displayName" = EXCLUDED."displayName",
    "color" = EXCLUDED."color",
    "sortOrder" = EXCLUDED."sortOrder";

COMMIT;
