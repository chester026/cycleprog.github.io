// DEV_FORCE_PLAN: one plan for every account while debugging. No database
// runs here, so an answer also means that nothing was looked up.
const { PLAN_LIMITS } = require('@bikelab/shared/constants');

function loadWith(plan) {
  process.env.DEV_FORCE_PLAN = plan;
  for (const id of ['../config', '../services/entitlements']) delete require.cache[require.resolve(id)];
  return require('../services/entitlements');
}

describe('DEV_FORCE_PLAN', () => {
  it('free holds an admin to the Free limits', async () => {
    const entitlements = loadWith('free');
    expect(await entitlements.getPlan(1, { isAdmin: true })).toEqual({
      tier: 'free', source: null, expiresAt: null, limits: PLAN_LIMITS.free,
    });
    await expect(entitlements.assertFeature(1, 'racePlan', 'race_plan', { isAdmin: true })).rejects.toMatchObject({ status: 402 });
  });

  it('pro lifts the limits for an account without an entitlement', async () => {
    const entitlements = loadWith('pro');
    expect(await entitlements.getPlan(1, { isAdmin: false })).toMatchObject({ tier: 'pro', limits: PLAN_LIMITS.pro });
    await expect(entitlements.assertFeature(1, 'racePlan', 'race_plan')).resolves.toBeUndefined();
  });
});
