/**
 * A coach reply during which the account's plan refused something
 * (docs/plans/pro-accounts.md): the tool call comes back with
 * `code: 'PLAN_LIMIT'` and the limit it hit, the model explains it in the
 * reply, and the client adds the way to Pro under that reply.
 */
import { PLAN_LIMIT_KINDS, PLAN_LIMIT_TOOL_CODE, type PlanLimitKind } from '../constants/plans.js';
import type { ToolCall } from '../types/coachUi.js';

const LIMIT_KINDS: readonly string[] = PLAN_LIMIT_KINDS;

function limitOfResult(result: unknown): PlanLimitKind | null {
  if (!result || typeof result !== 'object') return null;
  const { code, limit } = result as { code?: unknown; limit?: unknown };
  if (code !== PLAN_LIMIT_TOOL_CODE || typeof limit !== 'string' || !LIMIT_KINDS.includes(limit)) return null;
  return limit as PlanLimitKind;
}

/** The limits a reply ran into, each once, in the order they came up. Empty for an ordinary reply. */
export function planLimitsOfReply(toolCalls: readonly ToolCall[] | null | undefined): PlanLimitKind[] {
  const limits: PlanLimitKind[] = [];
  for (const call of toolCalls ?? []) {
    const limit = limitOfResult(call.result);
    if (limit && !limits.includes(limit)) limits.push(limit);
  }
  return limits;
}
