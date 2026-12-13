import { adminApi } from './client';
import {
    ClearPartnerOwnerDocument,
    PartnerOwnerCardDocument,
    SetPartnerOwnerDocument,
    type PartnerOwnerCardQuery,
} from './generated/graphql';

export type PartnerOwnerCard = NonNullable<PartnerOwnerCardQuery['partnerOwner']>;

export const OWNER_ERRORS: Record<string, string> = {
    PARTNER_OWNER_DATE_INVALID: 'partners.owner.errors.dateInvalid',
    PARTNER_OWNER_UNCHANGED: 'partners.owner.errors.unchanged',
    PARTNER_OWNER_NOT_ASSIGNED: 'partners.owner.errors.notAssigned',
    PARTNER_OWNER_UNKNOWN: 'partners.owner.errors.unknown',
};

export async function fetchPartnerOwner(partnerId: string): Promise<PartnerOwnerCard | null> {
    return (await adminApi(PartnerOwnerCardDocument, { partnerId })).partnerOwner;
}

export async function setPartnerOwner(
    partnerId: string,
    administratorId: string,
    validFrom: string,
): Promise<void> {
    await adminApi(SetPartnerOwnerDocument, { partnerId, administratorId, validFrom });
}

export async function clearPartnerOwner(partnerId: string, validFrom: string): Promise<void> {
    await adminApi(ClearPartnerOwnerDocument, { partnerId, validFrom });
}
