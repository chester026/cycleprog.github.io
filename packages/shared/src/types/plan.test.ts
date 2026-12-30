import { describe, expect, it } from 'vitest';
import { AccountPlanSchema, PlanLimitDetailsSchema } from './plan.js';

const free = {
  tier: 'free',
  source: null,
  expires_at: null,
  limits: { coach_messages_per_month: 20, active_goals: 2, training_plans_per_month: 4, plan_horizon_days: 7 },
  features: { race_plan: false, garmin_workouts: false, analysis_charts: false },
  usage: {
    coach_messages: { used: 3, max: 20, reset_at: '2027-01-01T00:00:00.000Z' },
    training_plans: { used: 0, max: 4, reset_at: '2027-01-01T00:00:00.000Z' },
    active_goals: { used: 1, max: 2 },
  },
};

describe('AccountPlanSchema', () => {
  it('accepts a free plan', () => {
    expect(AccountPlanSchema.parse(free)).toEqual(free);
  });

  it('accepts Pro: no limits, a source, an end date or none', () => {
    const pro = {
      ...free,
      tier: 'pro',
      source: 'admin',
      expires_at: '2027-06-01T00:00:00.000Z',
      limits: { coach_messages_per_month: null, active_goals: null, training_plans_per_month: null, plan_horizon_days: null },
      features: { race_plan: true, garmin_workouts: true, analysis_charts: true },
      usage: {
        coach_messages: { used: 140, max: null, reset_at: '2027-01-01T00:00:00.000Z' },
        training_plans: { used: 9, max: null, reset_at: '2027-01-01T00:00:00.000Z' },
        active_goals: { used: 5, max: null },
      },
    };
    expect(AccountPlanSchema.safeParse(pro).success).toBe(true);
    expect(AccountPlanSchema.safeParse({ ...pro, source: 'staff', expires_at: null }).success).toBe(true);
  });

  it('rejects an unknown tier', () => {
    expect(AccountPlanSchema.safeParse({ ...free, tier: 'gold' }).success).toBe(false);
  });
});

describe('PlanLimitDetailsSchema', () => {
  it('needs the limit and the tier; the numbers are optional', () => {
    expect(PlanLimitDetailsSchema.safeParse({ limit: 'race_plan', tier: 'free' }).success).toBe(true);
    expect(PlanLimitDetailsSchema.safeParse({ limit: 'coach_messages', tier: 'free', used: 20, max: 20, reset_at: 'x' }).success).toBe(true);
    expect(PlanLimitDetailsSchema.safeParse({ limit: 'nope', tier: 'free' }).success).toBe(false);
  });
});
