import type { PartnerRef } from '../api/counterpartyParties';

// The server's joined partner label as links, only when the resolved partners account for all of it.
export function partnerNameLinks(
    counterpartyIds: readonly string[],
    partners: ReadonlyMap<string, PartnerRef>,
    label: string,
): PartnerRef[] | null {
    const found = new Map(
        counterpartyIds.flatMap(id => {
            const partner = partners.get(id);
            return partner ? [[partner.id, partner] as const] : [];
        }),
    );
    const links = [...found.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
    const names = [...new Set(links.map(p => p.name))].sort().join(', ');
    return links.length && names === label.split(', ').sort().join(', ') ? links : null;
}
