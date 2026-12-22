import { adminApi } from './client';
import { fetchPriceTypeNames } from './discounts';
import { FacetValueNamesByCodeDocument } from './generated/graphql';

const CHUNK = 100;
let priceTypes: Promise<Map<string, string>> | null = null;

// The price type list is a few rows; it is read once.
function priceTypeNames(): Promise<Map<string, string>> {
    priceTypes ??= fetchPriceTypeNames().then(
        rows => new Map(rows.map(r => [r.code, r.name])),
        e => {
            priceTypes = null;
            throw e;
        },
    );
    return priceTypes;
}

async function facetValueNames(codes: string[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for (let from = 0; from < codes.length; from += CHUNK) {
        const chunk = codes.slice(from, from + CHUNK);
        const { facetValues } = await adminApi(FacetValueNamesByCodeDocument, {
            options: { take: chunk.length, filter: { code: { in: chunk } } },
        });
        for (const v of facetValues.items) found.set(v.code, v.name);
    }
    return found;
}

// Display names of price type and product group codes; a lookup that fails leaves the code to show.
export async function fetchCodeNames(
    entries: Array<{ priceTypeCode?: string | null; facetValueCode?: string | null }>,
): Promise<Map<string, string>> {
    const codes = [...new Set(entries.flatMap(e => (e.facetValueCode ? [e.facetValueCode] : [])))];
    const [types, values] = await Promise.allSettled([priceTypeNames(), facetValueNames(codes)]);
    const names = new Map<string, string>();
    for (const part of [types, values]) {
        if (part.status === 'fulfilled')
            for (const [code, name] of part.value) names.set(code, name);
        else console.warn('[special-terms] could not resolve code names:', part.reason);
    }
    return names;
}
