/**
 * Account domain contract (T-7.1). Backs `server/routes/account.js` —
 * self-service account deletion and the account's plan
 * (docs/plans/pro-accounts.md).
 */
import { z } from 'zod';
import { defineEndpoint } from './define.js';
import { AccountPlanSchema, PlanTierSchema } from '../../types/plan.js';

export const account = {
  plan: defineEndpoint({
    method: 'GET',
    path: '/api/account/plan',
    response: AccountPlanSchema,
    auth: true,
    summary: 'The tier, what it allows and what has been used this month.',
  }),

  previewPlan: defineEndpoint({
    method: 'PUT',
    path: '/api/account/plan/preview',
    body: z.object({ tier: PlanTierSchema }),
    response: AccountPlanSchema,
    auth: true,
    admin: true,
    summary: "Show an admin's own account as Free, limits included, or as Pro again.",
  }),

  remove: defineEndpoint({
    method: 'DELETE',
    path: '/api/account',
    response: z.object({ success: z.boolean(), message: z.string() }),
    auth: true,
  }),
};
