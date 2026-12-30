import { describe, expect, it } from 'vitest';
import { ApiError } from './errors.js';
import { planLimitOfError } from './planLimit.js';

describe('planLimitOfError', () => {
  it('reads which limit a 402 is about', () => {
    const details = { limit: 'active_goals', tier: 'free', used: 2, max: 2 };
    expect(planLimitOfError(new ApiError(402, 'The Free plan holds 2 active goals', 'PLAN_LIMIT_REACHED', details))).toEqual(details);
  });

  it('is null for any other error, and for a plan error it cannot read', () => {
    expect(planLimitOfError(new ApiError(429, 'Too many requests', 'RATE_LIMITED'))).toBeNull();
    expect(planLimitOfError(new ApiError(402, 'x', 'PLAN_LIMIT_REACHED'))).toBeNull();
    expect(planLimitOfError(new ApiError(402, 'x', 'PLAN_LIMIT_REACHED', { limit: 'nope', tier: 'free' }))).toBeNull();
    expect(planLimitOfError(new Error('offline'))).toBeNull();
    expect(planLimitOfError(null)).toBeNull();
    expect(planLimitOfError('PLAN_LIMIT_REACHED')).toBeNull();
  });
});
