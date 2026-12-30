/**
 * Date and counter arithmetic of the account plans
 * (docs/plans/pro-accounts.md). The limits themselves are in
 * `constants/plans.ts`.
 */
import { addDaysStr, type DateString } from '../calendar/dates.js';

const pad = (n: number): string => String(n).padStart(2, '0');

export interface UsagePeriod {
  /** First day of the month the counters run over, `YYYY-MM-01` (UTC). */
  start: DateString;
  /** The instant they start again: 00:00 UTC on the first of next month. */
  resetAt: string;
}

/**
 * The month a usage counter belongs to. A UTC calendar month, like the daily
 * AI budget's UTC day: the same instant for every rider and every server.
 */
export function usagePeriod(now: Date): UsagePeriod {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: `${year}-${pad(month + 1)}-01`,
    resetAt: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

/** The last day the coach may schedule a session on; null when the plan sets no horizon. */
export function planHorizonEnd(today: DateString, horizonDays: number | null): DateString | null {
  return horizonDays == null ? null : addDaysStr(today, horizonDays);
}

/** What is left of a limit, never below zero; null when there is no limit. */
export function usageLeft(used: number, max: number | null): number | null {
  return max == null ? null : Math.max(0, max - used);
}

/** True when the next unit would go over the limit. */
export function limitReached(used: number, max: number | null): boolean {
  return max != null && used >= max;
}
