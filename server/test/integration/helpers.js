// Shared helpers for integration tests (T-1.7).
const bcrypt = require('bcrypt');

// Inserts a user directly (bypassing /api/register + email verification —
// this suite already covers that flow separately in auth.test.js) and
// returns {id, email, token} via a real /api/login call, so every test gets
// a session JWT produced by the exact same code path a real client would
// use.
//
// `pro: true` gives the account Pro the way the admin panel does. Without it
// the account is on the Free plan and meets its limits
// (docs/plans/pro-accounts.md) — a test that is not about plans and needs
// more than they allow asks for Pro.
async function createUser(pool, app, request, { email, password = 'Sup3rSecret!', isAdmin = false, emailVerified = true, pro = false } = {}) {
  const finalEmail = email || `user-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const passwordHash = await bcrypt.hash(password, 10);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, name, email_verified, is_admin, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     RETURNING id, email`,
    [finalEmail, passwordHash, 'Test User', emailVerified, isAdmin]
  );
  const user = result.rows[0];
  if (pro) await grantPro(pool, user.id);

  if (!emailVerified) {
    // Caller wants an unverified user for a specific test (e.g. login
    // rejection) — no token to mint, since /api/login would 403.
    return { id: user.id, email: user.email, password, token: null };
  }

  const loginRes = await request(app).post('/api/login').send({ email: finalEmail, password });
  if (loginRes.status !== 200) {
    throw new Error(`createUser: login failed unexpectedly: ${loginRes.status} ${JSON.stringify(loginRes.body)}`);
  }
  return { id: user.id, email: user.email, password, token: loginRes.body.token };
}

async function grantPro(pool, userId) {
  await pool.query(`INSERT INTO user_entitlements (user_id, source) VALUES ($1, 'admin')`, [userId]);
}

module.exports = { createUser, grantPro };
