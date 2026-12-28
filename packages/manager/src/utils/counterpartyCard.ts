export interface CardPartner {
    id: string;
    name: string;
}

// The server nulls the id of a partner the viewer may not see.
export function readablePartner(
    current: { id: string | null; name: string | null } | null | undefined,
    canReadPartners: boolean,
): CardPartner | null {
    return canReadPartners && current?.id
        ? { id: current.id, name: current.name ?? current.id }
        : null;
}

export function counterpartyCardPath(counterpartyId: string, partnerId?: string | null): string {
    return partnerId
        ? `/partners/${partnerId}/counterparties/${counterpartyId}`
        : `/customers/${counterpartyId}`;
}

export type PartnerLineState = 'none' | 'visible' | 'hidden';

// null is "no current partner"; an object without an id is a partner the viewer may not see.
export function partnerLineState(
    current: { id: string | null } | null | undefined,
    canReadPartners: boolean,
): PartnerLineState {
    if (!current) return 'none';
    return canReadPartners && current.id ? 'visible' : 'hidden';
}

export function counterpartySettlementsPath(
    counterpartyId: string,
    partnerId?: string | null,
): string {
    return `${counterpartyCardPath(counterpartyId, partnerId)}?tab=settlements`;
}
