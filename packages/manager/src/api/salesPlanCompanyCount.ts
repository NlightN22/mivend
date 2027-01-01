import { adminApi } from './client';
import {
    SalesPlanCompanyCountChannelsDocument,
    type SalesPlanCompanyCountChannelsQuery,
} from './generated/graphql';

export type CompanyCountChannel =
    SalesPlanCompanyCountChannelsQuery['salesPlanCompanyCountChannels'][number];

export async function fetchCompanyCountChannels(versionId: string): Promise<CompanyCountChannel[]> {
    return (await adminApi(SalesPlanCompanyCountChannelsDocument, { versionId }))
        .salesPlanCompanyCountChannels;
}
