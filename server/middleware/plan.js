// Account-plan gates for routes (docs/plans/pro-accounts.md). Mount after
// authMiddleware. A refusal is the 402 PLAN_LIMIT_REACHED envelope from
// services/entitlements.js, rendered by errorHandler.
const entitlements = require('../services/entitlements');
const logger = require('../lib/logger');
const { ApiError } = require('../lib/apiError');

const adminOf = (req) => ({ isAdmin: req.userRow?.is_admin === true });

/** 402 unless the rider's plan has the feature. `feature` is a PLAN_LIMITS key, `limit` the kind the client is told. */
function requireFeature(feature, limit) {
  return async function requirePlanFeature(req, res, next) {
    await entitlements.assertFeature(req.user.userId, feature, limit, adminOf(req));
    next();
  };
}

/** 402 when one more active goal would go over the plan. */
async function requireGoalSlot(req, res, next) {
  await entitlements.assertCanAddGoal(req.user.userId, adminOf(req));
  next();
}

// 402 when the month's coach messages are used up; otherwise leaves the plan
// and the usage it read on `req.coachPlan` for the reply. Like the AI budget
// (services/aiBudget.js) it fails open: a failed lookup must not take the
// coach down — the reply then runs without plan limits, and is not counted.
async function requireCoachMessage(req, res, next) {
  try {
    req.coachPlan = await entitlements.assertCoachMessage(req.user.userId, adminOf(req));
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.error({ err: err.message }, '[plan] coach message check failed, allowing request through:');
  }
  next();
}

module.exports = { requireFeature, requireGoalSlot, requireCoachMessage };
