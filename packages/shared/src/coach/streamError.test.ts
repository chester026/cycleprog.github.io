import { describe, expect, it } from 'vitest';
import { classifyStreamError } from './streamError.js';

describe('classifyStreamError', () => {
  it('recognises the AI_BUDGET_EXCEEDED envelope and hands back resetAt untouched', () => {
    const resetAt = '2026-09-25T00:00:00.000Z';
    expect(
      classifyStreamError(JSON.stringify({ error: 'Daily AI budget exceeded', code: 'AI_BUDGET_EXCEEDED', resetAt }))
    ).toEqual({ kind: 'budget', resetAt });
  });

  it('recognises the PLAN_LIMIT_REACHED envelope: which limit, its size and when it starts again', () => {
    const body = {
      error: 'You have used all 20 coach messages for this month.',
      code: 'PLAN_LIMIT_REACHED',
      details: { limit: 'coach_messages', tier: 'free', used: 20, max: 20, reset_at: '2027-01-01T00:00:00.000Z' },
    };
    expect(classifyStreamError(JSON.stringify(body))).toEqual({
      kind: 'plan_limit',
      limit: 'coach_messages',
      max: 20,
      resetAt: '2027-01-01T00:00:00.000Z',
    });
  });

  it('a plan limit without numbers still classifies; one without a known limit falls back to its text', () => {
    expect(
      classifyStreamError(JSON.stringify({ error: 'Pro only', code: 'PLAN_LIMIT_REACHED', details: { limit: 'race_plan', tier: 'free' } }))
    ).toEqual({ kind: 'plan_limit', limit: 'race_plan', max: null, resetAt: null });
    for (const details of [undefined, 'x', {}, { limit: 7 }, { limit: 'something_else' }]) {
      expect(classifyStreamError(JSON.stringify({ error: 'Pro only', code: 'PLAN_LIMIT_REACHED', details }))).toEqual({
        kind: 'message',
        text: 'Pro only',
      });
    }
  });

  it("uses another JSON envelope's `error` text verbatim", () => {
    expect(classifyStreamError(JSON.stringify({ error: 'Conversation not found', code: 'CONVERSATION_NOT_FOUND' }))).toEqual({
      kind: 'message',
      text: 'Conversation not found',
    });
  });

  it('is generic for JSON with neither a known code nor `error`, including a budget code without resetAt', () => {
    expect(classifyStreamError(JSON.stringify({ foo: 'bar' }))).toEqual({ kind: 'generic' });
    expect(classifyStreamError(JSON.stringify({ code: 'AI_BUDGET_EXCEEDED' }))).toEqual({ kind: 'generic' });
  });

  it('passes a non-JSON body (or a JSON primitive) through as-is', () => {
    expect(classifyStreamError('unauthorized')).toEqual({ kind: 'message', text: 'unauthorized' });
    expect(classifyStreamError('42')).toEqual({ kind: 'message', text: '42' });
    expect(classifyStreamError('null')).toEqual({ kind: 'message', text: 'null' });
  });

  it('is generic for an empty or missing body', () => {
    expect(classifyStreamError(undefined)).toEqual({ kind: 'generic' });
    expect(classifyStreamError(null)).toEqual({ kind: 'generic' });
    expect(classifyStreamError('')).toEqual({ kind: 'generic' });
  });
});
