// SQL for account plans (docs/plans/pro-accounts.md): user_entitlements —
// what makes an account Pro — and plan_usage, the monthly counters.
// Logic in services/entitlements.js.
const { pool } = require('../db');

const IN_FORCE = `revoked_at IS NULL AND starts_at <= NOW() AND (expires_at IS NULL OR expires_at > NOW())`;

/**
 * The entitlement that decides the account's plan right now, or null: among
 * those in force, one without an end date first, then the one ending last.
 */
async function findActive(userId, db = pool) {
  const result = await db.query(
    `SELECT id, tier, source, product_id, starts_at, expires_at
       FROM user_entitlements
      WHERE user_id = $1 AND ${IN_FORCE}
      ORDER BY expires_at DESC NULLS FIRST
      LIMIT 1`,
    [userId]
  );
  return result.rows[0] || null;
}

/** Hand-given Pro: one row per account, replaced by the next grant. */
async function upsertAdminGrant(userId, { expiresAt, grantedBy, note }, db = pool) {
  const updated = await db.query(
    `UPDATE user_entitlements
        SET expires_at = $2, revoked_at = NULL, starts_at = NOW(), granted_by = $3, note = $4, updated_at = NOW()
      WHERE user_id = $1 AND source = 'admin'
      RETURNING *`,
    [userId, expiresAt, grantedBy, note]
  );
  if (updated.rowCount > 0) return updated.rows[0];
  const inserted = await db.query(
    `INSERT INTO user_entitlements (user_id, source, expires_at, granted_by, note)
     VALUES ($1, 'admin', $2, $3, $4)
     RETURNING *`,
    [userId, expiresAt, grantedBy, note]
  );
  return inserted.rows[0];
}

async function revokeAdminGrant(userId, db = pool) {
  const result = await db.query(
    `UPDATE user_entitlements SET revoked_at = NOW(), updated_at = NOW()
      WHERE user_id = $1 AND source = 'admin' AND revoked_at IS NULL`,
    [userId]
  );
  return result.rowCount;
}

/**
 * A store subscription as the store last reported it. Keyed by (source,
 * external_id): the first purchase inserts, a renewal moves expires_at, a
 * refund sets revoked_at, a re-subscribe clears it.
 */
async function upsertStoreEntitlement({ userId, source, externalId, productId, expiresAt, revokedAt }, db = pool) {
  const result = await db.query(
    `INSERT INTO user_entitlements (user_id, source, external_id, product_id, expires_at, revoked_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (source, external_id) WHERE external_id IS NOT NULL DO UPDATE SET
       user_id = EXCLUDED.user_id,
       product_id = EXCLUDED.product_id,
       expires_at = EXCLUDED.expires_at,
       revoked_at = EXCLUDED.revoked_at,
       updated_at = NOW()
     RETURNING *`,
    [userId, source, externalId, productId || null, expiresAt || null, revokedAt || null]
  );
  return result.rows[0];
}

/** `{is_admin, preview_free_plan}` of an account, or undefined when there is none. */
async function getStaffFlags(userId, db = pool) {
  const result = await db.query('SELECT is_admin, preview_free_plan FROM users WHERE id = $1', [userId]);
  return result.rows[0];
}

async function setFreePreview(userId, on, db = pool) {
  await db.query('UPDATE users SET preview_free_plan = $2 WHERE id = $1', [userId, on]);
}

async function userExists(userId, db = pool) {
  const result = await db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
  return result.rowCount > 0;
}

/** `{metric: used}` for the month starting on `periodStart`; a metric never used is absent. */
async function getUsage(userId, periodStart, db = pool) {
  const result = await db.query('SELECT metric, used FROM plan_usage WHERE user_id = $1 AND period_start = $2', [
    userId,
    periodStart,
  ]);
  return Object.fromEntries(result.rows.map((row) => [row.metric, row.used]));
}

async function addUsage(userId, metric, periodStart, db = pool) {
  const result = await db.query(
    `INSERT INTO plan_usage (user_id, metric, period_start, used)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (user_id, metric, period_start) DO UPDATE SET used = plan_usage.used + 1
     RETURNING used`,
    [userId, metric, periodStart]
  );
  return result.rows[0].used;
}

async function countActiveGoals(userId, db = pool) {
  const result = await db.query(`SELECT COUNT(*)::int AS n FROM meta_goals WHERE user_id = $1 AND status = 'active'`, [userId]);
  return result.rows[0].n;
}

module.exports = {
  findActive,
  upsertAdminGrant,
  revokeAdminGrant,
  upsertStoreEntitlement,
  getStaffFlags,
  setFreePreview,
  userExists,
  getUsage,
  addUsage,
  countActiveGoals,
};
