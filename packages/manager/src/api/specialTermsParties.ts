import { adminApi } from './client';
import { SpecialTermsCounterpartyDocument } from './generated/graphql';
import { fetchPartners } from './partnersList';

export interface PartyOption {
    value: string;
    label: string;
}

const PARTNER_MATCHES = 20;

// Partners inside the caller's partner scope by name.
export async function searchPartnerOptions(term: string): Promise<PartyOption[]> {
    const found = await fetchPartners({
        filter: { name: { contains: term.trim() } },
        take: PARTNER_MATCHES,
    });
    return found.items.map(p => ({ value: p.id, label: p.name }));
}

// The partner the counterparty belongs to today and its main contract (an ERP id).
export async function fetchCounterpartyParty(
    id: string,
): Promise<{ partner: PartyOption | null; mainContractId: string | null }> {
    const { counterparty } = await adminApi(SpecialTermsCounterpartyDocument, { id });
    const partner = counterparty?.currentPartner;
    return {
        partner: partner?.id ? { value: partner.id, label: partner.name ?? partner.id } : null,
        mainContractId: counterparty?.mainContractId ?? null,
    };
}
