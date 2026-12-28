-- Account plans: Free and Pro (docs/plans/pro-accounts.md).
--
-- An account is Free unless it holds an entitlement that is in force. What a
-- plan allows is not stored: it is one table in @bikelab/shared
-- (constants/plans.ts), so changing a limit is a deploy, not a migration.
--
-- user_entitlements — one row per thing that makes an account Pro.
--   source      — 'admin' (given by hand in the admin panel) today; the store
--                 purchase flow will write 'app_store' / 'google_play'.
--   external_id — the store's stable id of the subscription (Apple's
--                 originalTransactionId, Google's purchase token). Unique per
--                 source, so a renewal or a server notification updates its
--                 row instead of adding one. NULL for 'admin'.
--   expires_at  — NULL = no end date.
--   revoked_at  — set when it is taken back (admin) or refunded (store);
--                 the row stays as the record of what the account had.
-- In force = revoked_at IS NULL AND starts_at <= now AND (expires_at IS NULL
-- OR expires_at > now).
CREATE TABLE IF NOT EXISTS user_entitlements (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier        TEXT NOT NULL DEFAULT 'pro' CHECK (tier IN ('pro')),
  source      TEXT NOT NULL CHECK (source IN ('admin', 'app_store', 'google_play')),
  external_id TEXT,
  product_id  TEXT,
  starts_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ,
  revoked_at  TIMESTAMPTZ,
  granted_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_entitlements_user_idx ON user_entitlements (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_entitlements_external_idx
  ON user_entitlements (source, external_id) WHERE external_id IS NOT NULL;

-- plan_usage — what a plan counts per calendar month (UTC): the rider's
-- messages to the coach and the training plans the coach put in the
-- calendar. A counter of its own rather than COUNT(*) over coach_messages:
-- deleting a conversation must not give the messages back.
CREATE TABLE IF NOT EXISTS plan_usage (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric       TEXT NOT NULL CHECK (metric IN ('coach_messages', 'training_plans')),
  period_start DATE NOT NULL,
  used         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, metric, period_start)
);
