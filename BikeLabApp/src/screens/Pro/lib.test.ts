import {PLAN_RESET_AT, freePlan, proPlan as makeProPlan} from './planFixtures';
import {FREE_LIMITS, cardOfLimit, coachMessagesLeft, formatExpiryDate, formatResetDate, planAllowances, usageMeters} from './lib';

const RESET = PLAN_RESET_AT;

const proPlan = makeProPlan();

describe('cardOfLimit', () => {
  it('maps a limit to its card; the horizon belongs to the season card', () => {
    expect(cardOfLimit('coach_messages')).toBe('coach_messages');
    expect(cardOfLimit('plan_horizon')).toBe('training_plans');
    expect(cardOfLimit('race_plan')).toBe('race_plan');
    expect(cardOfLimit('analysis_charts')).toBe('analysis_charts');
    expect(cardOfLimit(undefined)).toBeNull();
  });
});

describe('FREE_LIMITS', () => {
  it('is the Free row of the shared table', () => {
    expect(FREE_LIMITS).toEqual({coachMessages: 20, activeGoals: 2, plans: 4, horizonDays: 7});
  });
});

describe('usageMeters', () => {
  it('gives a meter per limit on Free, full at the limit and never over it', () => {
    expect(usageMeters(freePlan({messages: 5, plans: 4, goals: 3}))).toEqual([
      {kind: 'coach_messages', labelKey: 'pro.statMessages', used: 5, max: 20, fraction: 0.25},
      {kind: 'training_plans', labelKey: 'pro.statPlans', used: 4, max: 4, fraction: 1},
      {kind: 'active_goals', labelKey: 'pro.statGoals', used: 3, max: 2, fraction: 1},
    ]);
  });

  it('has nothing to meter on Pro or before the plan has loaded', () => {
    expect(usageMeters(proPlan)).toEqual([]);
    expect(usageMeters(undefined)).toEqual([]);
  });

  it('a limit of zero reads as full', () => {
    const plan = freePlan();
    plan.usage.active_goals = {used: 0, max: 0};
    expect(usageMeters(plan)[2].fraction).toBe(1);
  });
});

describe('coachMessagesLeft', () => {
  it('counts down and stops at zero', () => {
    expect(coachMessagesLeft(freePlan({messages: 3}))).toBe(17);
    expect(coachMessagesLeft(freePlan({messages: 20}))).toBe(0);
    expect(coachMessagesLeft(freePlan({messages: 23}))).toBe(0);
  });

  it('is null without a limit or a plan', () => {
    expect(coachMessagesLeft(proPlan)).toBeNull();
    expect(coachMessagesLeft(undefined)).toBeNull();
  });
});

describe('dates', () => {
  it('names the first of the month, whatever the phone’s time zone', () => {
    expect(formatResetDate(RESET, 'en')).toMatch(/1/);
    expect(formatResetDate(RESET, 'en')).toMatch(/January/);
  });

  it('gives the day Pro ends with its year', () => {
    expect(formatExpiryDate('2027-06-14T12:00:00.000Z', 'en')).toMatch(/2027/);
  });

  it('is empty for something that is not a date', () => {
    expect(formatResetDate('soon', 'en')).toBe('');
    expect(formatExpiryDate('', 'en')).toBe('');
  });
});

describe('planAllowances', () => {
  it('counts what a limited plan still allows', () => {
    expect(planAllowances(freePlan({messages: 20, plans: 1, goals: 3}))).toEqual([
      {kind: 'coach_messages', left: 0},
      {kind: 'active_goals', left: 0},
      {kind: 'training_plans', left: 3},
    ]);
  });

  it('is empty without limits', () => {
    expect(planAllowances(proPlan)).toEqual([]);
  });
});
