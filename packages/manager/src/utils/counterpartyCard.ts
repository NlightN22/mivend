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
