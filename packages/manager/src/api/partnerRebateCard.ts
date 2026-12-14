import { adminApi } from './client';
import {
    RebatePartnerCardDocument,
    RebateProgramPartnerCheckDocument,
    type RebatePartnerCardQuery,
} from './generated/graphql';

export type PartnerRebateCard = RebatePartnerCardQuery['rebatePartnerCard'];
export type PartnerRebateAgreement = PartnerRebateCard['agreements'][number];
export type PartnerRebateProgram = PartnerRebateCard['programs'][number];
export type PartnerRebateAvailableProgram = PartnerRebateCard['availablePrograms'][number];
export type PartnerRebateSettlement = PartnerRebateCard['settlements'][number];

export async function fetchPartnerRebateCard(partnerUuid: string): Promise<PartnerRebateCard> {
    return (await adminApi(RebatePartnerCardDocument, { partnerUuid })).rebatePartnerCard;
}

export async function checkPartnerProgram(
    programUuid: string,
    partnerUuid: string,
): Promise<string> {
    const data = await adminApi(RebateProgramPartnerCheckDocument, { programUuid, partnerUuid });
    return data.rebateProgramPartnerCheck;
}
