import { adminApi } from './client';
import {
    CreateSalesPlanDocument,
    SalesPlanCreatableDepartmentsDocument,
    type SalesPlanBasis,
} from './generated/graphql';
import { asDateTime, type PlanPeriod } from '../utils/salesPlanPeriod';

export interface CreatableDepartment {
    erpId: string;
    name: string;
    planExists: boolean;
    // Set only when the caller may open that plan.
    existingPlanId: string | null;
}

export interface CreatedPlan {
    id: string;
    number: string;
}

// The server marks the departments that already have a plan for the period, so the form never guesses.
export async function fetchCreatableDepartments(
    period: PlanPeriod,
): Promise<CreatableDepartment[]> {
    const data = await adminApi(SalesPlanCreatableDepartmentsDocument, {
        periodStart: asDateTime(period.start),
        periodEnd: asDateTime(period.end),
    });
    return data.salesPlanCreatableDepartments;
}

export async function createSalesPlan(
    departmentErpId: string,
    period: PlanPeriod,
    basis: SalesPlanBasis,
    kpiCodes: string[],
    options: { territoryId?: string; modelId?: string } = {},
): Promise<CreatedPlan> {
    const data = await adminApi(CreateSalesPlanDocument, {
        input: {
            departmentErpId: options.territoryId ? undefined : departmentErpId,
            territoryId: options.territoryId,
            modelId: options.modelId,
            periodStart: asDateTime(period.start),
            periodEnd: asDateTime(period.end),
            basis,
            kpiCodes,
        },
    });
    return data.createSalesPlan;
}
