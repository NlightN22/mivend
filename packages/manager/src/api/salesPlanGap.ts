import { AdminApiError, adminApi } from './client';
import { SalesPlanCompanyGapDocument, type SalesPlanCompanyGapQuery } from './generated/graphql';

export type CompanyGap = SalesPlanCompanyGapQuery['salesPlanCompanyGap'];
export type CompanyGapKpi = CompanyGap['kpis'][number];
export type CompanyGapDepartment = CompanyGapKpi['departments'][number];

// Information for the company-wide scope: any other caller is refused, which here means "nothing to show".
export async function fetchCompanyGap(month: string): Promise<CompanyGap | null> {
    try {
        const data = await adminApi(SalesPlanCompanyGapDocument, { month });
        return data.salesPlanCompanyGap;
    } catch (error) {
        if (error instanceof AdminApiError && error.code === 'FORBIDDEN') return null;
        throw error;
    }
}
