import { adminApi } from './client';
import { CounterpartyPartiesDocument } from './generated/graphql';

export interface PartnerRef {
    id: string;
    name: string;
}

export interface CounterpartyParty {
    name: string;
    partner: PartnerRef | null;
}

export type CounterpartyKey = 'ids' | 'erpIds';

// The server's cap on one `ids` / `erpIds` request.
const BATCH = 200;

// A partner the caller may not read arrives without an id and counts as none.
export function toPartnerRef(
    partner: { id?: string | null; name?: string | null } | null | undefined,
): PartnerRef | null {
    return partner?.id ? { id: partner.id, name: partner.name ?? partner.id } : null;
}

export async function fetchCounterpartyParties(
    keys: string[],
    by: CounterpartyKey = 'ids',
): Promise<Map<string, CounterpartyParty>> {
    const unique = [...new Set(keys.filter(Boolean))];
    const batches: string[][] = [];
    for (let at = 0; at < unique.length; at += BATCH) batches.push(unique.slice(at, at + BATCH));
    const pages = await Promise.all(
        batches.map(batch =>
            adminApi(CounterpartyPartiesDocument, {
                options: { [by]: batch, take: batch.length },
            }),
        ),
    );
    return new Map(
        pages
            .flatMap(page => page.counterparties.items)
            .map(c => [
                String(by === 'ids' ? c.id : c.erpId),
                { name: c.shortName, partner: toPartnerRef(c.currentPartner) },
            ]),
    );
}
