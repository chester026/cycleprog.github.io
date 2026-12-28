import { describe, expect, it } from 'vitest';
import { PLAN_LIMITS, PLAN_TIERS } from './plans.js';

describe('PLAN_LIMITS', () => {
  it('has a row per tier', () => {
    expect(Object.keys(PLAN_LIMITS).sort()).toEqual([...PLAN_TIERS].sort());
  });

  it('free is the owner’s numbers (28.12.2026): 20 messages, 2 goals, 4 plans, a week ahead', () => {
    expect(PLAN_LIMITS.free).toEqual({
      coachMessagesPerMonth: 20,
      activeGoals: 2,
      trainingPlansPerMonth: 4,
      planHorizonDays: 7,
      racePlan: false,
      garminWorkouts: false,
      analysisCharts: false,
    });
  });

  it('pro lifts every limit', () => {
    expect(Object.values(PLAN_LIMITS.pro).every((v) => v === null || v === true)).toBe(true);
  });
});
