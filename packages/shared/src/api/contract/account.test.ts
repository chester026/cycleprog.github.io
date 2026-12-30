import { describe, it, expect } from 'vitest';
import { account } from './account.js';

describe('account contract', () => {
  it('remove: accepts the success payload', () => {
    expect(account.remove.response.safeParse({ success: true, message: 'Account deleted successfully' }).success).toBe(true);
  });

  it('remove: rejects a payload missing success', () => {
    expect(account.remove.response.safeParse({ message: 'ok' }).success).toBe(false);
  });

  it('plan: accepts a free plan with its usage, rejects one without usage', () => {
    const plan = {
      tier: 'free',
      source: null,
      expires_at: null,
      limits: { coach_messages_per_month: 20, active_goals: 2, training_plans_per_month: 4, plan_horizon_days: 7 },
      features: { race_plan: false, garmin_workouts: false, analysis_charts: false },
      usage: {
        coach_messages: { used: 0, max: 20, reset_at: '2027-01-01T00:00:00.000Z' },
        training_plans: { used: 0, max: 4, reset_at: '2027-01-01T00:00:00.000Z' },
        active_goals: { used: 0, max: 2 },
      },
    };
    expect(account.plan.response.safeParse(plan).success).toBe(true);
    const { usage: _usage, ...withoutUsage } = plan;
    expect(account.plan.response.safeParse(withoutUsage).success).toBe(false);
  });
});
