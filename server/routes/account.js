// DELETE /api/account (T-4.1 domain extraction, moved verbatim from
// server.js) and GET /api/account/plan (docs/plans/pro-accounts.md).
const express = require('express');
const router = express.Router();
const logger = require('../lib/logger');
const { authMiddleware, requireAdmin } = require('../middleware/auth');
const { patchAsyncRoutes } = require('../lib/asyncRoutes');
const stravaOAuth = require('../services/strava/oauth');
const stravaActivities = require('../services/strava/activities');
const { activitiesCache, bikesCache } = stravaActivities;
const accountRepo = require('../repositories/account');
const identityAccounts = require('../services/identity/accounts');
const { contract: c } = require('@bikelab/shared/api');
const { contract } = require('../middleware/contract');
const entitlements = require('../services/entitlements');

patchAsyncRoutes(router);

// The rider's plan, its limits and this month's use — what the clients draw
// the meters, the locks and the Pro screen from.
router.get('/plan', authMiddleware, contract(c.account.plan), async (req, res) => {
  res.json(await entitlements.getAccountPlan(req.user.userId, { isAdmin: req.userRow?.is_admin === true }));
});

// Admins only: see one's own account as Free or as Pro, from the phone too.
router.put('/plan/preview', authMiddleware, requireAdmin, contract(c.account.previewPlan), async (req, res) => {
  res.json(await entitlements.previewPlan(req.user.userId, req.body.tier));
});

// --- Endpoint для удаления аккаунта пользователем ---
router.delete('/', authMiddleware, contract(c.account.remove), async (req, res) => {
  const userId = req.user.userId;
  try {
    // Деавторизуем атлета в Strava (освобождаем квоту)
    const stravaAccessToken = await accountRepo.getStravaAccessToken(userId);
    if (stravaAccessToken) {
      await stravaOAuth.deauthorize(stravaAccessToken);
    }

    // Apple requires the Sign in with Apple grant to be revoked when the
    // account goes; the identity rows themselves fall with the user row.
    await identityAccounts.revokeGrantsForUser(userId);

    await accountRepo.deleteAccountCascade(userId);

    // Очищаем серверные кэши
    await activitiesCache.delete(userId);
    await bikesCache.delete(userId);

    logger.debug(`🗑️ Account deleted: userId=${userId}`);
    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (error) {
    if (error instanceof accountRepo.AccountNotFoundError) {
      return res.status(404).json({ error: 'User not found', code: 'USER_NOT_FOUND' });
    }
    logger.error({ err: error }, 'Error deleting account:');
    res.status(500).json({ error: 'Failed to delete account', code: 'INTERNAL' });
  }
});

module.exports = router;
