-- New one-to-one calls snapshot this independent routing policy. Existing call
-- providers and the LiveKit group/live-radio settings are untouched.
CREATE TABLE "call_routing_policy" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "route" TEXT NOT NULL CHECK ("route" IN ('LIVEKIT', 'P2P')),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "call_routing_policy" ("id", "route") VALUES (1, 'LIVEKIT');
