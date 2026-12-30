// What the Pro screen, the coach chat's meter and the Profile row show of an
// account's plan (docs/plans/pro-accounts.md). Pure: the numbers come from
// GET /api/account/plan, and what Free has from the shared table of limits.
import {PLAN_LIMITS, type PlanLimitKind} from '@bikelab/shared/constants';
import {usageLeft} from '@bikelab/shared/calc';
import type {AccountPlan} from '@bikelab/shared/types';

/** What can bring a rider to the Pro screen: a limit, or the locked Analysis charts, which have no refusal of their own. */
export type ProHighlight = PlanLimitKind | 'analysis_charts';

/** The cards of the Pro screen. `plan_horizon` belongs to the season card. */
export type ProCardKind = Exclude<ProHighlight, 'plan_horizon'>;

/** The card a limit belongs to — the one the screen marks when that limit brought the rider there. */
export function cardOfLimit(limit: ProHighlight | undefined): ProCardKind | null {
  if (!limit) return null;
  return limit === 'plan_horizon' ? 'training_plans' : limit;
}

/** What Free has of the things Pro lifts, from the shared table — the cards' struck-through numbers. */
export const FREE_LIMITS = {
  coachMessages: PLAN_LIMITS.free.coachMessagesPerMonth,
  activeGoals: PLAN_LIMITS.free.activeGoals,
  plans: PLAN_LIMITS.free.trainingPlansPerMonth ?? 0,
  horizonDays: PLAN_LIMITS.free.planHorizonDays ?? 0,
};

export interface UsageMeter {
  kind: 'coach_messages' | 'training_plans' | 'active_goals';
  labelKey: string;
  used: number;
  max: number;
  /** 0..1, how full the bar is. */
  fraction: number;
}

/** The month's counters of a plan that has limits; none on Pro. */
export function usageMeters(plan: AccountPlan | undefined): UsageMeter[] {
  if (!plan) return [];
  const rows = [
    {kind: 'coach_messages', labelKey: 'pro.statMessages', ...plan.usage.coach_messages},
    {kind: 'training_plans', labelKey: 'pro.statPlans', ...plan.usage.training_plans},
    {kind: 'active_goals', labelKey: 'pro.statGoals', ...plan.usage.active_goals},
  ] as const;
  const meters: UsageMeter[] = [];
  for (const {kind, labelKey, used, max} of rows) {
    if (max == null) continue;
    meters.push({kind, labelKey, used, max, fraction: max === 0 ? 1 : Math.min(1, used / max)});
  }
  return meters;
}

/** Coach messages left this month; null when the plan does not limit them or is not loaded. */
export function coachMessagesLeft(plan: AccountPlan | undefined): number | null {
  if (!plan) return null;
  return usageLeft(plan.usage.coach_messages.used, plan.usage.coach_messages.max);
}

export interface PlanAllowance {
  kind: UsageMeter['kind'];
  left: number;
}

/** What a limited plan still allows: messages and plans until the month ends, goals beside the active ones. */
export function planAllowances(plan: AccountPlan): PlanAllowance[] {
  const kinds = ['coach_messages', 'active_goals', 'training_plans'] as const;
  return kinds.flatMap(kind => {
    const left = usageLeft(plan.usage[kind].used, plan.usage[kind].max);
    return left == null ? [] : [{kind, left}];
  });
}

/**
 * "1 January" — the day a monthly counter starts again. The instant is
 * midnight UTC on the first of the month, so it is formatted in UTC: local
 * time west of Greenwich would name the day before.
 */
export function formatResetDate(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(language, {day: 'numeric', month: 'long', timeZone: 'UTC'});
}

/** "14 June 2027" — the day Pro ends, in the rider's own time. */
export function formatExpiryDate(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(language, {day: 'numeric', month: 'long', year: 'numeric'});
}
