import { adminApi } from './client';
import {
    DiscountRegistryEntryDocument,
    PublishSpecialTermsDocument,
    StopSpecialTermsDocument,
    type StopSpecialTermsMutation,
} from './generated/graphql';
import { fetchCodeNames } from './codeNames';
import { fetchCounterpartyNames } from './customers';
import type { DiscountRegistryItem } from './discountsList';

export interface SpecialTermsDetail {
    codeNames: Map<string, string>;
    entry: DiscountRegistryItem & {
        commitmentExceptionReason: string | null;
        approvalUrl: string | null;
    };
    customers: Array<{ id: string; name: string }>;
}

// Null when the row does not exist or is not visible to the caller.
export async function fetchSpecialTerms(id: string): Promise<SpecialTermsDetail | null> {
    const { discountRegistryEntry } = await adminApi(DiscountRegistryEntryDocument, { id });
    if (!discountRegistryEntry) return null;
    const ids = discountRegistryEntry.counterpartyIds ?? [];
    const [names, codeNames] = await Promise.all([
        fetchCounterpartyNames(ids),
        fetchCodeNames([discountRegistryEntry]),
    ]);
    return {
        codeNames,
        entry: discountRegistryEntry,
        customers: ids.map(cid => ({ id: cid, name: names.get(cid) ?? cid })),
    };
}

export async function publishSpecialTerms(id: string, published: boolean): Promise<boolean> {
    const { publishSpecialTerms: entry } = await adminApi(PublishSpecialTermsDocument, {
        id,
        published,
    });
    return entry.publishedToClient;
}

export type StoppedSpecialTerms = StopSpecialTermsMutation['stopSpecialTerms'];

export async function stopSpecialTerms(id: string, reason: string): Promise<StoppedSpecialTerms> {
    return (await adminApi(StopSpecialTermsDocument, { id, reason })).stopSpecialTerms;
}
