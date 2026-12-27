import { AdminApiError, adminApi } from './client';
import { OWNER_ERRORS } from './partnerOwner';
import { PRICE_TYPE_ERRORS } from './partnerPriceType';
import { STRUCTURE_ERRORS } from './partnerStructure';
import {
    CreatePartnerDocument,
    LinkPartnerCounterpartyDocument,
    PartnerCardDocument,
    PartnerCounterpartiesPageDocument,
    PartnerCreditDocument,
    PartnerResponsibleCandidatesDocument,
    UnlinkPartnerCounterpartyDocument,
    UpdatePartnerDocument,
    type PartnerCardQuery,
    type PartnerCounterpartiesPageQuery,
    type PartnerCreateInput,
    type PartnerInput,
} from './generated/graphql';

export type PartnerCardData = NonNullable<PartnerCardQuery['partner']>;
export type PartnerCounterpartyItem =
    PartnerCounterpartiesPageQuery['partnerCounterparties']['items'][number];

export interface PartnerCreditFigures {
    amount: string | null;
    termDays: number | null;
}

export const PARTNER_STATUSES = ['active', 'inactive'] as const;

const REASONS = new Map<string, string>(
    Object.entries({
        PARTNER_NAME_REQUIRED: 'partners.errors.nameRequired',
        PARTNER_RESPONSIBLE_OUT_OF_SCOPE: 'partners.errors.responsibleOutOfScope',
        PARTNER_INVALID_STATUS: 'partners.errors.invalidStatus',
        PARTNER_COUNTERPARTY_ALREADY_LINKED: 'partners.errors.counterpartyLinked',
        PARTNER_COUNTERPARTY_NOT_LINKED: 'partners.errors.counterpartyNotLinked',
        PARTNER_LAST_COUNTERPARTY: 'partners.errors.lastCounterparty',
        PARTNER_SITE_ALREADY_LINKED: 'partners.errors.siteLinked',
        PARTNER_SITE_NOT_LINKED: 'partners.errors.siteNotLinked',
        PARTNER_SITE_DERIVED: 'partners.errors.siteDerived',
        PARTNER_COUNTERPARTY_TAX_ID_INVALID: 'partners.wizard.issues.taxIdInvalid',
        PARTNER_RESPONSIBLE_REQUIRED: 'partners.wizard.issues.managerRequired',
        PARTNER_TOO_MANY_SITES: 'partners.wizard.errors.tooManySites',
        FORBIDDEN: 'partners.errors.forbidden',
        ENTITY_NOT_FOUND: 'partners.errors.notAvailable',
        ...STRUCTURE_ERRORS,
        ...OWNER_ERRORS,
        ...PRICE_TYPE_ERRORS,
    }),
);

export function partnerErrorKey(error: unknown, fallback: string): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && REASONS.get(code)) || fallback;
}

export async function fetchPartner(id: string): Promise<PartnerCardData | null> {
    return (await adminApi(PartnerCardDocument, { id })).partner;
}

export async function fetchPartnerCredit(id: string): Promise<PartnerCreditFigures | null> {
    const partner = (await adminApi(PartnerCreditDocument, { id })).partner;
    return partner && { amount: partner.creditLimitAmount, termDays: partner.creditTermDays };
}

export async function fetchPartnerCounterparties(
    partnerId: string,
    take: number,
    skip: number,
    search?: string,
    activeOnly?: boolean,
): Promise<PartnerCounterpartiesPageQuery['partnerCounterparties']> {
    return (
        await adminApi(PartnerCounterpartiesPageDocument, {
            partnerId,
            take,
            skip,
            search,
            activeOnly,
        })
    ).partnerCounterparties;
}

export async function fetchResponsibleCandidates(): Promise<
    Array<{ value: string; label: string }>
> {
    const data = await adminApi(PartnerResponsibleCandidatesDocument);
    return data.partnerResponsibleCandidates.map(c => ({ value: c.id, label: c.name }));
}

export async function createPartner(input: PartnerCreateInput): Promise<string> {
    return (await adminApi(CreatePartnerDocument, { input })).createPartner.id;
}

export async function updatePartner(id: string, input: PartnerInput): Promise<void> {
    await adminApi(UpdatePartnerDocument, { id, input });
}

export async function linkPartnerCounterparty(
    partnerId: string,
    counterpartyId: string,
): Promise<void> {
    await adminApi(LinkPartnerCounterpartyDocument, { partnerId, counterpartyId });
}

export async function unlinkPartnerCounterparty(
    partnerId: string,
    counterpartyId: string,
): Promise<void> {
    await adminApi(UnlinkPartnerCounterpartyDocument, { partnerId, counterpartyId });
}
