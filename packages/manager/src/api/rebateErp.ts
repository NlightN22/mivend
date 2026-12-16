import { adminApi } from './client';
import { ownershipArg, type Ownership } from './ownership';
import {
    RebateErpAnomaliesDocument,
    RebateErpSummaryDocument,
    type RebateErpAnomaliesQuery,
    type RebateErpSummaryQuery,
} from './generated/graphql';

export type RebateErpSummary = RebateErpSummaryQuery['rebateErpSummary'];
export type RebateErpSummaryRow = RebateErpSummary['rows'][number];
export type RebateErpAnomaly = RebateErpAnomaliesQuery['rebateErpAnomalies']['items'][number];

export const ERP_STATES = ['notSent', 'blocked', 'sent', 'accepted', 'posted', 'rejected'] as const;
export const ERP_ANOMALIES = [
    'unanswered',
    'rejected',
    'versionMismatch',
    'amountChanged',
    'duplicate',
] as const;
export const ERP_ANOMALIES_PAGE = 20;

export async function fetchRebateErpSummary(ownership: Ownership): Promise<RebateErpSummary> {
    return (
        await adminApi(RebateErpSummaryDocument, {
            options: { ownership: ownershipArg(ownership) },
        })
    ).rebateErpSummary;
}

export async function fetchRebateErpAnomalies(
    ownership: Ownership,
    skip: number,
): Promise<{ items: RebateErpAnomaly[]; totalItems: number }> {
    return (
        await adminApi(RebateErpAnomaliesDocument, {
            options: { ownership: ownershipArg(ownership), take: ERP_ANOMALIES_PAGE, skip },
        })
    ).rebateErpAnomalies;
}
