// Account plans as GET /api/account/plan returns them, for tests.
import type {AccountPlan} from '@bikelab/shared/types';

export const PLAN_RESET_AT = '2027-01-01T00:00:00.000Z';

export function freePlan(used: {messages?: number; plans?: number; goals?: number} = {}): AccountPlan {
  return {
    tier: 'free',
    source: null,
    expires_at: null,
    limits: {coach_messages_per_month: 20, active_goals: 2, training_plans_per_month: 4, plan_horizon_days: 7},
    features: {race_plan: false, garmin_workouts: false, analysis_charts: false},
    usage: {
      coach_messages: {used: used.messages ?? 0, max: 20, reset_at: PLAN_RESET_AT},
      training_plans: {used: used.plans ?? 0, max: 4, reset_at: PLAN_RESET_AT},
      active_goals: {used: used.goals ?? 0, max: 2},
    },
  };
}

export function proPlan(overrides: Partial<AccountPlan> = {}): AccountPlan {
  return {
    tier: 'pro',
    source: 'admin',
    expires_at: null,
    limits: {coach_messages_per_month: null, active_goals: null, training_plans_per_month: null, plan_horizon_days: null},
    features: {race_plan: true, garmin_workouts: true, analysis_charts: true},
    usage: {
      coach_messages: {used: 140, max: null, reset_at: PLAN_RESET_AT},
      training_plans: {used: 6, max: null, reset_at: PLAN_RESET_AT},
      active_goals: {used: 5, max: null},
    },
    ...overrides,
  };
}
