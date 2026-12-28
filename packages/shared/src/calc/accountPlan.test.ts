import { describe, expect, it } from 'vitest';
import { limitReached, planHorizonEnd, usageLeft, usagePeriod } from './accountPlan.js';

describe('usagePeriod', () => {
  it('is the UTC calendar month of the instant', () => {
    expect(usagePeriod(new Date('2026-12-28T10:00:00Z'))).toEqual({
      start: '2026-12-01',
      resetAt: '2027-01-01T00:00:00.000Z',
    });
  });

  it('does not follow the local date across a month edge', () => {
    // 23:30 on 31 January in UTC−5 is already February in UTC.
    expect(usagePeriod(new Date('2026-02-01T04:30:00Z')).start).toBe('2026-02-01');
    expect(usagePeriod(new Date('2026-01-31T23:59:59Z'))).toEqual({
      start: '2026-01-01',
      resetAt: '2026-02-01T00:00:00.000Z',
    });
  });
});

describe('planHorizonEnd', () => {
  it('is today plus the horizon', () => {
    expect(planHorizonEnd('2026-12-28', 7)).toBe('2027-01-04');
  });

  it('is null without a horizon', () => {
    expect(planHorizonEnd('2026-12-28', null)).toBeNull();
  });
});

describe('usageLeft / limitReached', () => {
  it('counts down to zero and stays there', () => {
    expect(usageLeft(0, 20)).toBe(20);
    expect(usageLeft(19, 20)).toBe(1);
    expect(usageLeft(25, 20)).toBe(0);
    expect(limitReached(19, 20)).toBe(false);
    expect(limitReached(20, 20)).toBe(true);
    expect(limitReached(25, 20)).toBe(true);
  });

  it('has nothing to count without a limit', () => {
    expect(usageLeft(1000, null)).toBeNull();
    expect(limitReached(1000, null)).toBe(false);
  });
});
