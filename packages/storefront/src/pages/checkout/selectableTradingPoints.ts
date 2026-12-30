export interface DeliverySiteInput {
    own: boolean;
    counterpartyName: string;
    point: { id: string; name: string; address: string; isActive: boolean };
}

export interface DeliverySiteOption {
    id: string;
    name: string;
    address: string;
    // Set for a site of another counterparty of the same partner; shown as a note, never blocks.
    otherCounterparty: string | null;
}

export function selectableTradingPoints(sites: DeliverySiteInput[]): DeliverySiteOption[] {
    return sites
        .filter(s => s.point.isActive)
        .map(s => ({
            id: s.point.id,
            name: s.point.name,
            address: s.point.address,
            otherCounterparty: s.own ? null : s.counterpartyName,
        }));
}
