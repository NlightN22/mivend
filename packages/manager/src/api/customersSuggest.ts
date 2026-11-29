import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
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

// The group label is its own id; it travels as a group token so a colon in a label stays safe.
export function customerGroupSuggest(): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    const labels = customerSuggest('shortName', true);
    return async (prefix, signal) =>
        (await labels(prefix, signal)).map(label => groupToken(label, label));
}
