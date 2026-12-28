import {useMutation} from '@tanstack/react-query';
import type {AccountPlan} from '@bikelab/shared/types';
import {account, api} from '../api';
import {queryClient} from '../queryClient';
import {queryKeys} from '../keys';

/**
 * PUT /api/account/plan/preview — an admin's own account as Free or as Pro.
 * The server holds the choice and applies the plan's real limits; everything
 * the app draws from the plan follows from this one cache entry.
 */
export function usePreviewPlan() {
  return useMutation({
    mutationFn: (tier: AccountPlan['tier']): Promise<AccountPlan> => api.call(account.previewPlan, {body: {tier}}),
    onSuccess: plan => queryClient.setQueryData<AccountPlan>(queryKeys.accountPlan, plan),
  });
}
