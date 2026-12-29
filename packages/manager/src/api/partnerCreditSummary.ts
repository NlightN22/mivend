import { adminApi } from './client';
import { PartnerCreditSummaryDocument, type PartnerCreditSummaryQuery } from './generated/graphql';

export type PartnerCreditSummary = NonNullable<PartnerCreditSummaryQuery['partnerCreditSummary']>;

export async function fetchPartnerCreditSummary(
    partnerId: string,
): Promise<PartnerCreditSummary | null> {
    return (await adminApi(PartnerCreditSummaryDocument, { partnerId })).partnerCreditSummary;
}
