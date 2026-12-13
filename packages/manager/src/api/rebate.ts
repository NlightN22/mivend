import { adminApi } from './client';
import {
    RebateAgreementsOfPartnerDocument,
    RebateProgressDocument,
    RebateSettlementsDocument,
    type RebateAgreementsOfPartnerQuery,
    type RebateProgressQuery,
    type RebateSettlementsQuery,
} from './generated/graphql';

export type RebateAgreement = RebateAgreementsOfPartnerQuery['rebateAgreementsOfPartner'][number];
export type RebateProgress = NonNullable<RebateProgressQuery['rebateProgress']>;
export type RebateSettlement = RebateSettlementsQuery['rebateSettlements'][number];

export const REBATE_AGREEMENT_TAKE = 20;
export const REBATE_SETTLEMENT_TAKE = 12;

export async function fetchRebateAgreements(partnerUuid: string): Promise<RebateAgreement[]> {
    const data = await adminApi(RebateAgreementsOfPartnerDocument, {
        partnerUuid,
        take: REBATE_AGREEMENT_TAKE,
    });
    return data.rebateAgreementsOfPartner;
}

export async function fetchRebateProgress(agreementUuid: string): Promise<RebateProgress | null> {
    return (await adminApi(RebateProgressDocument, { agreementUuid })).rebateProgress;
}

export async function fetchRebateSettlements(agreementUuid: string): Promise<RebateSettlement[]> {
    const data = await adminApi(RebateSettlementsDocument, {
        agreementUuid,
        take: REBATE_SETTLEMENT_TAKE,
    });
    return data.rebateSettlements;
}
