import { adminApi } from './client';
import {
    CreateSalesPlanDocument,
    SalesPlanCreatableDepartmentsDocument,
    SalesPlanForPeriodDocument,
    type SalesPlanBasis,
} from './generated/graphql';
import { asDateTime, type PlanPeriod } from '../utils/salesPlanPeriod';

export interface CreatableDepartment {
    erpId: string;
    name: string;
}

export interface ExistingPlan {
    id: string;
    number: string;
}

export async function fetchCreatableDepartments(): Promise<CreatableDepartment[]> {
    const data = await adminApi(SalesPlanCreatableDepartmentsDocument, {});
    return data.salesPlanCreatableDepartments;
}

// A department has one plan per period; the form shows it instead of letting the server refuse.
export async function findPlanForPeriod(
    departmentErpId: string,
    period: PlanPeriod,
): Promise<ExistingPlan | null> {
    const data = await adminApi(SalesPlanForPeriodDocument, {
        filter: {
            departmentErpId: { eq: departmentErpId },
            periodStart: { eq: asDateTime(period.start) },
            periodEnd: { eq: asDateTime(period.end) },
        },
    });
    return data.salesPlans.items[0] ?? null;
}

export async function createSalesPlan(
    departmentErpId: string,
    period: PlanPeriod,
    basis: SalesPlanBasis,
): Promise<ExistingPlan> {
    const data = await adminApi(CreateSalesPlanDocument, {
        input: {
            departmentErpId,
            periodStart: asDateTime(period.start),
            periodEnd: asDateTime(period.end),
            basis,
        },
    });
    return data.createSalesPlan;
}
