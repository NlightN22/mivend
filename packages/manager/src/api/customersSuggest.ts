import { adminApi } from './client';
import { CustomerFilterSuggestionsDocument } from './generated/graphql';

export type CustomerSuggestField = 'shortName' | 'inn' | 'erpGroupLabel';

// The server answers only from counterparties the caller may list; abort drops the stale keystroke's request.
export function customerSuggest(
    field: CustomerSuggestField,
    group = false,
): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async (prefix, signal) => {
        const data = await adminApi(
            CustomerFilterSuggestionsDocument,
            { field, prefix, group },
            { signal },
        );
        return data.counterpartyFilterSuggestions;
    };
}

// The server answers group tokens (`id:path (count)`): the hierarchy path and the size of the subtree.
export function customerGroupSuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return customerSuggest('shortName', true);
}
