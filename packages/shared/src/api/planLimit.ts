/**
 * Reads the account-plan refusal out of a failed request
 * (docs/plans/pro-accounts.md): the server answers 402 `PLAN_LIMIT_REACHED`
 * with `details` saying which limit, and the clients open the Pro screen on
 * that row instead of showing an error.
 */
import { PLAN_LIMIT_CODE } from '../constants/plans.js';
import { PlanLimitDetailsSchema, type PlanLimitDetails } from '../types/plan.js';

/** The limit an error is about, or null when it is some other error. */
export function planLimitOfError(error: unknown): PlanLimitDetails | null {
  if (!error || typeof error !== 'object') return null;
  const { code, details } = error as { code?: unknown; details?: unknown };
  if (code !== PLAN_LIMIT_CODE) return null;
  const parsed = PlanLimitDetailsSchema.safeParse(details);
  return parsed.success ? parsed.data : null;
}
