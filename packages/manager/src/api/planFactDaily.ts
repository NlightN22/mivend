import { adminApi } from './client';
import { SalesPlanFactDailyDocument, type SalesPlanFactDailyQuery } from './generated/graphql';
import { businessMonth } from './salesDynamics';

export type PlanFactDaily = SalesPlanFactDailyQuery['salesPlanFactDaily'];

export const fetchPlanFactDaily = async (
    administratorId: string,
    lineId: string | null,
): Promise<PlanFactDaily> =>
    (
        await adminApi(SalesPlanFactDailyDocument, {
            administratorId,
            month: businessMonth(),
            lineId,
        })
    ).salesPlanFactDaily;
