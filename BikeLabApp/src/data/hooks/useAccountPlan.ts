import {useQuery} from '@tanstack/react-query';
import type {AccountPlan} from '@bikelab/shared/types';
import {account, api} from '../api';
import {queryKeys} from '../keys';

/**
 * GET /api/account/plan — the rider's plan (Free or Pro), what it allows and
 * what has been used this month (docs/plans/pro-accounts.md). The server
 * decides everything; this only tells the app what to draw — the meter in
 * the coach chat, the locks, the Pro screen.
 */
export function useAccountPlan() {
  return useQuery({
    queryKey: queryKeys.accountPlan,
    queryFn: (): Promise<AccountPlan> => api.call(account.plan),
  });
}
