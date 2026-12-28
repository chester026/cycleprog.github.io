/**
 * Classifies a failed /api/coach/chat response body so the client can show a
 * rider-safe message. A non-2xx response (aiBudget.js's requireAiBudget,
 * auth, validation) is a plain JSON error envelope (`{error, code}`,
 * server/lib/apiError.js) — never the SSE stream itself. Formatting and
 * translation stay with the client.
 */

import { PLAN_LIMIT_CODE, PLAN_LIMIT_KINDS, type PlanLimitKind } from '../constants/plans.js';

export type StreamError =
  /** 429 AI_BUDGET_EXCEEDED — the client renders "limit reached, resets at <local time>". */
  | { kind: 'budget'; resetAt: string }
  /**
   * 402 PLAN_LIMIT_REACHED — the account's plan does not allow another
   * message (docs/plans/pro-accounts.md). The client shows its limit card
   * with the way to Pro instead of an error bubble.
   */
  | { kind: 'plan_limit'; limit: PlanLimitKind; max: number | null; resetAt: string | null }
  /** Text safe to show as-is: a JSON envelope's `error`, or a non-JSON body. */
  | { kind: 'message'; text: string }
  /** Nothing usable (empty body, or JSON with neither a known code nor `error`). */
  | { kind: 'generic' };

export const AI_BUDGET_EXCEEDED_CODE = 'AI_BUDGET_EXCEEDED';

export function classifyStreamError(rawBody: string | undefined | null): StreamError {
  if (!rawBody) return { kind: 'generic' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { kind: 'message', text: rawBody };
  }
  if (!parsed || typeof parsed !== 'object') return { kind: 'message', text: rawBody };
  const body = parsed as { code?: unknown; error?: unknown; resetAt?: unknown; details?: unknown };
  if (body.code === PLAN_LIMIT_CODE) {
    const planLimit = planLimitFromDetails(body.details);
    if (planLimit) return planLimit;
  }
  if (body.code === AI_BUDGET_EXCEEDED_CODE && typeof body.resetAt === 'string') {
    return { kind: 'budget', resetAt: body.resetAt };
  }
  if (typeof body.error === 'string') return { kind: 'message', text: body.error };
  return { kind: 'generic' };
}

const LIMIT_KINDS: readonly string[] = PLAN_LIMIT_KINDS;

function planLimitFromDetails(details: unknown): Extract<StreamError, { kind: 'plan_limit' }> | null {
  if (!details || typeof details !== 'object') return null;
  const { limit, max, reset_at: resetAt } = details as { limit?: unknown; max?: unknown; reset_at?: unknown };
  if (typeof limit !== 'string' || !LIMIT_KINDS.includes(limit)) return null;
  return {
    kind: 'plan_limit',
    limit: limit as PlanLimitKind,
    max: typeof max === 'number' ? max : null,
    resetAt: typeof resetAt === 'string' ? resetAt : null,
  };
}
