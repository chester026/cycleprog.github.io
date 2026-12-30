import { describe, expect, it } from 'vitest';
import { planLimitsOfReply } from './planLimit.js';
import type { ToolCall } from '../types/coachUi.js';

const call = (name: string, result: unknown): ToolCall => ({ name, args: {}, result, status: 'done' });

describe('planLimitsOfReply', () => {
  it('is empty for a reply without tool calls or without a refusal', () => {
    expect(planLimitsOfReply(undefined)).toEqual([]);
    expect(planLimitsOfReply(null)).toEqual([]);
    expect(planLimitsOfReply([])).toEqual([]);
    expect(planLimitsOfReply([call('get_calendar', { events: [] }), call('create_goal', { error: 'bad date' })])).toEqual([]);
  });

  it('lists each limit once, in order', () => {
    const refused = (limit: string) => ({ error: 'not on this plan', code: 'PLAN_LIMIT', limit });
    expect(
      planLimitsOfReply([
        call('get_calendar', { events: [] }),
        call('create_calendar_event', refused('plan_horizon')),
        call('create_calendar_event', refused('plan_horizon')),
        call('create_goal', refused('active_goals')),
      ])
    ).toEqual(['plan_horizon', 'active_goals']);
  });

  it('ignores results that only look like one', () => {
    expect(
      planLimitsOfReply([
        call('a', null),
        call('b', 'PLAN_LIMIT'),
        call('c', { code: 'PLAN_LIMIT' }),
        call('d', { code: 'PLAN_LIMIT', limit: 'unknown_limit' }),
        call('e', { code: 'TOOL_ERROR', limit: 'active_goals' }),
        { name: 'f', args: {}, status: 'running' },
      ])
    ).toEqual([]);
  });
});
