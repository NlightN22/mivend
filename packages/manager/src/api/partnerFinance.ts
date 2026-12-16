import { adminApi } from './client';
import { PartnerFinanceDocument, type PartnerFinanceQuery } from './generated/graphql';

export type PartnerFinanceView = NonNullable<PartnerFinanceQuery['partnerFinance']>;
export type PartnerFinanceCounterpartyView = PartnerFinanceView['counterparties'][number];

export async function fetchPartnerFinance(partnerId: string): Promise<PartnerFinanceView | null> {
    return (await adminApi(PartnerFinanceDocument, { partnerId })).partnerFinance;
}
