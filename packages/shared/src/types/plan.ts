/**
 * The rider's account plan as `GET /api/account/plan` returns it
 * (docs/plans/pro-accounts.md): the tier, what it allows and what has been
 * used. Limits are in `constants/plans.ts`; `null` = not limited.
 */
import { z } from 'zod';
import { ENTITLEMENT_SOURCES, PLAN_LIMIT_KINDS, PLAN_TIERS } from '../constants/plans.js';

export const PlanTierSchema = z.enum(PLAN_TIERS);
export const PlanLimitKindSchema = z.enum(PLAN_LIMIT_KINDS);

const MonthlyUsageSchema = z.object({
  used: z.number().int().nonnegative(),
  max: z.number().int().nonnegative().nullable(),
  /** ISO instant the counter starts again. */
  reset_at: z.string(),
});

export const AccountPlanSchema = z.object({
  tier: PlanTierSchema,
  /** What makes the account Pro: an entitlement's source, or `staff` for an admin. Null on free. */
  source: z.enum([...ENTITLEMENT_SOURCES, 'staff']).nullable(),
  /** When Pro ends; null on free and for Pro without an end date. */
  expires_at: z.string().nullable(),
  limits: z.object({
    coach_messages_per_month: z.number().int().nullable(),
    active_goals: z.number().int().nullable(),
    training_plans_per_month: z.number().int().nullable(),
    plan_horizon_days: z.number().int().nullable(),
  }),
  features: z.object({
    race_plan: z.boolean(),
    garmin_workouts: z.boolean(),
    analysis_charts: z.boolean(),
  }),
  usage: z.object({
    coach_messages: MonthlyUsageSchema,
    training_plans: MonthlyUsageSchema,
    active_goals: z.object({
      used: z.number().int().nonnegative(),
      max: z.number().int().nonnegative().nullable(),
    }),
  }),
});
export type AccountPlan = z.infer<typeof AccountPlanSchema>;

/** `details` of the 402 PLAN_LIMIT_REACHED envelope. */
export const PlanLimitDetailsSchema = z.object({
  limit: PlanLimitKindSchema,
  tier: PlanTierSchema,
  used: z.number().optional(),
  max: z.number().nullable().optional(),
  reset_at: z.string().optional(),
});
export type PlanLimitDetails = z.infer<typeof PlanLimitDetailsSchema>;
