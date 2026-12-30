/**
 * Account plans (docs/plans/pro-accounts.md). One table of what each plan
 * allows: the server enforces it, the clients draw meters and locks from the
 * same numbers. `null` = not limited by the plan (the daily AI token budget
 * and the hourly rate limit still apply to everyone).
 */
export const PLAN_TIERS = ['free', 'pro'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export interface PlanLimits {
  /** Messages the rider sends to the coach in a calendar month (UTC). */
  coachMessagesPerMonth: number | null;
  /** Goals with status `active` at one time. Completed goals do not count. */
  activeGoals: number | null;
  /** Training plans the coach puts in the calendar in a calendar month (UTC). */
  trainingPlansPerMonth: number | null;
  /** How far ahead of today the coach may schedule a training session. */
  planHorizonDays: number | null;
  /** Race plan from a route file (GPX / FIT). */
  racePlan: boolean;
  /** The week's sessions and workout files on the Garmin Edge. */
  garminWorkouts: boolean;
  /**
   * The app's Analysis charts: power dynamics, heart rate vs speed, cadence vs
   * speed. No route and no limit kind: the app draws them from the activities
   * it already has, so on Free it skips the work instead of being refused.
   */
  analysisCharts: boolean;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    coachMessagesPerMonth: 20,
    activeGoals: 2,
    trainingPlansPerMonth: 4,
    planHorizonDays: 7,
    racePlan: false,
    garminWorkouts: false,
    analysisCharts: false,
  },
  pro: {
    coachMessagesPerMonth: null,
    activeGoals: null,
    trainingPlansPerMonth: null,
    planHorizonDays: null,
    racePlan: true,
    garminWorkouts: true,
    analysisCharts: true,
  },
};

/** What a rider ran into. The clients pick the copy and the paywall's highlighted row by this. */
export const PLAN_LIMIT_KINDS = [
  'coach_messages',
  'active_goals',
  'training_plans',
  'plan_horizon',
  'race_plan',
  'garmin_workouts',
] as const;
export type PlanLimitKind = (typeof PLAN_LIMIT_KINDS)[number];

/** `code` of the 402 envelope a route answers when the plan does not allow the request. */
export const PLAN_LIMIT_CODE = 'PLAN_LIMIT_REACHED';
/** `code` on a coach tool result the plan refused (the reply still streams). */
export const PLAN_LIMIT_TOOL_CODE = 'PLAN_LIMIT';

/** Counters kept per calendar month in `plan_usage`. */
export const PLAN_USAGE_METRICS = ['coach_messages', 'training_plans'] as const;
export type PlanUsageMetric = (typeof PLAN_USAGE_METRICS)[number];

/** Where an entitlement came from. The store sources are written by the purchase flow. */
export const ENTITLEMENT_SOURCES = ['admin', 'app_store', 'google_play'] as const;
export type EntitlementSource = (typeof ENTITLEMENT_SOURCES)[number];
