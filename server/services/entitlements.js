// Account plans: Free and Pro (docs/plans/pro-accounts.md). Who is on which
// plan, what has been used this month, and the one error every refusal is
// answered with. What a plan allows is @bikelab/shared's PLAN_LIMITS.
//
// An account is Pro while it holds an entitlement in force
// (repositories/entitlements.js) or is an admin; otherwise Free. An admin can
// have their own account answered as Free (previewPlan). There is no
// "plan" column to keep in step: the answer is read when it is needed.
const { PLAN_LIMITS, PLAN_LIMIT_CODE } = require('@bikelab/shared/constants');
const { usagePeriod, limitReached, planHorizonEnd } = require('@bikelab/shared/calc');
const { fmtDate } = require('@bikelab/shared/calendar');
const { ApiError } = require('../lib/apiError');
const repo = require('../repositories/entitlements');
const config = require('../config');

const iso = (value) => (value instanceof Date ? value.toISOString() : value ?? null);

/**
 * @param {number} userId
 * @param {{isAdmin?: boolean}} [opts] pass the caller's `req.userRow.is_admin`
 *   when it is at hand; left out, it is read here.
 * @returns {Promise<{tier: 'free'|'pro', source: string|null, expiresAt: string|null, limits: object}>}
 */
async function getPlan(userId, { isAdmin } = {}) {
  const forced = config.DEV_FORCE_PLAN;
  if (forced) return { tier: forced, source: forced === 'pro' ? 'staff' : null, expiresAt: null, limits: PLAN_LIMITS[forced] };
  // Riders cost no extra query: the flags are read only for an admin, or when
  // the caller does not know.
  const flags = isAdmin === false ? null : await repo.getStaffFlags(userId);
  const admin = flags?.is_admin === true;
  const free = { tier: 'free', source: null, expiresAt: null, limits: PLAN_LIMITS.free };
  // Before the entitlement: the preview shows Free whatever the admin holds.
  if (admin && flags.preview_free_plan) return free;
  const entitlement = await repo.findActive(userId);
  if (entitlement) {
    return { tier: 'pro', source: entitlement.source, expiresAt: iso(entitlement.expires_at), limits: PLAN_LIMITS.pro };
  }
  if (admin) return { tier: 'pro', source: 'staff', expiresAt: null, limits: PLAN_LIMITS.pro };
  return free;
}

/** This month's counters: `{coach_messages, training_plans, resetAt}`. */
async function getMonthlyUsage(userId, now = new Date()) {
  const period = usagePeriod(now);
  const used = await repo.getUsage(userId, period.start);
  return { coach_messages: used.coach_messages || 0, training_plans: used.training_plans || 0, resetAt: period.resetAt };
}

/** Adds one to a monthly counter. Counted for every plan — Pro has no limit, but the admin panel shows the use. */
async function recordUsage(userId, metric, now = new Date()) {
  return repo.addUsage(userId, metric, usagePeriod(now).start);
}

/** The body of GET /api/account/plan (shared AccountPlanSchema). */
async function getAccountPlan(userId, opts) {
  const [plan, usage, activeGoals] = await Promise.all([
    getPlan(userId, opts),
    getMonthlyUsage(userId),
    repo.countActiveGoals(userId),
  ]);
  const { limits } = plan;
  return {
    tier: plan.tier,
    source: plan.source,
    expires_at: plan.expiresAt,
    limits: {
      coach_messages_per_month: limits.coachMessagesPerMonth,
      active_goals: limits.activeGoals,
      training_plans_per_month: limits.trainingPlansPerMonth,
      plan_horizon_days: limits.planHorizonDays,
    },
    features: {
      race_plan: limits.racePlan,
      garmin_workouts: limits.garminWorkouts,
      analysis_charts: limits.analysisCharts,
    },
    usage: {
      coach_messages: { used: usage.coach_messages, max: limits.coachMessagesPerMonth, reset_at: usage.resetAt },
      training_plans: { used: usage.training_plans, max: limits.trainingPlansPerMonth, reset_at: usage.resetAt },
      active_goals: { used: activeGoals, max: limits.activeGoals },
    },
  };
}

// The text is English and complete in itself: the App Store build knows
// nothing of plans and shows `error` as it is. Newer clients go by `code`
// and `details.limit` and use their own copy.
const LIMIT_MESSAGES = {
  coach_messages: (max) => `You have used all ${max} coach messages of this month on the Free plan. BikeLab Pro has no monthly limit.`,
  active_goals: (max) => `The Free plan holds ${max} active goals at a time. Complete or delete one, or go Pro for more.`,
  training_plans: (max) => `The Free plan includes ${max} training plans a month, and they are used up. BikeLab Pro has no monthly limit.`,
  plan_horizon: (max) => `On the Free plan training is planned up to ${max} days ahead. BikeLab Pro plans the whole season.`,
  race_plan: () => 'Race plans from a route file are part of BikeLab Pro.',
  garmin_workouts: () => 'Workouts on the Garmin Edge are part of BikeLab Pro.',
};

/** The 402 every route answers when the plan does not allow the request. */
function planLimitError(limit, plan, { used, max, resetAt } = {}) {
  return new ApiError(402, PLAN_LIMIT_CODE, LIMIT_MESSAGES[limit](max), {
    limit,
    tier: plan.tier,
    ...(used !== undefined && { used }),
    ...(max !== undefined && { max }),
    ...(resetAt !== undefined && { reset_at: resetAt }),
  });
}

/** Throws the 402 when the rider has no coach messages left this month. Returns the plan and the usage it read. */
async function assertCoachMessage(userId, opts) {
  const plan = await getPlan(userId, opts);
  const usage = await getMonthlyUsage(userId);
  const max = plan.limits.coachMessagesPerMonth;
  if (limitReached(usage.coach_messages, max)) {
    throw planLimitError('coach_messages', plan, { used: usage.coach_messages, max, resetAt: usage.resetAt });
  }
  return { plan, usage };
}

/** Throws the 402 when one more active goal would go over the plan. */
async function assertCanAddGoal(userId, opts) {
  const plan = await getPlan(userId, opts);
  const max = plan.limits.activeGoals;
  if (max == null) return;
  const used = await repo.countActiveGoals(userId);
  if (limitReached(used, max)) throw planLimitError('active_goals', plan, { used, max });
}

/** Throws the 402 unless the plan has the feature (`racePlan` | `garminWorkouts`). */
async function assertFeature(userId, feature, limit, opts) {
  const plan = await getPlan(userId, opts);
  if (!plan.limits[feature]) throw planLimitError(limit, plan);
}

/** The last date the coach may put a session on for this plan, or null. Server-local "today", like the coach's own. */
function horizonEnd(plan, now = new Date()) {
  return planHorizonEnd(fmtDate(now), plan.limits.planHorizonDays);
}

/** Lets an admin see their own account as Free. Entitlements are not touched. */
async function previewPlan(userId, tier) {
  await repo.setFreePreview(userId, tier === 'free');
  return getAccountPlan(userId);
}

// --- Giving and taking Pro ---------------------------------------------------

async function summary(userId) {
  const plan = await getPlan(userId);
  return { success: true, plan: plan.tier, pro_source: plan.source, pro_expires_at: plan.expiresAt };
}

/** Admin panel: Pro by hand, until `expiresAt` or (null) until taken back. */
async function grantPro(userId, { expiresAt = null, grantedBy = null, note = null } = {}) {
  if (!(await repo.userExists(userId))) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
  if (expiresAt != null && new Date(expiresAt).getTime() <= Date.now()) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'expires_at must be in the future');
  }
  await repo.upsertAdminGrant(userId, { expiresAt, grantedBy, note });
  return summary(userId);
}

async function revokePro(userId) {
  if (!(await repo.userExists(userId))) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');
  await repo.revokeAdminGrant(userId);
  return summary(userId);
}

/**
 * The one place a store purchase lands (docs/plans/pro-accounts.md §7): the
 * purchase-verification route and the store's server notifications both end
 * here with what the store says about one subscription.
 */
async function applyStoreSubscription({ userId, source, externalId, productId, expiresAt, revokedAt }) {
  if (!externalId) throw new ApiError(400, 'VALIDATION_ERROR', 'externalId is required');
  return repo.upsertStoreEntitlement({ userId, source, externalId, productId, expiresAt, revokedAt });
}

module.exports = {
  getPlan,
  getMonthlyUsage,
  recordUsage,
  getAccountPlan,
  previewPlan,
  planLimitError,
  assertCoachMessage,
  assertCanAddGoal,
  assertFeature,
  horizonEnd,
  grantPro,
  revokePro,
  applyStoreSubscription,
};
