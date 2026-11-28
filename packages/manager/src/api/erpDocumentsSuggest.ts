import { adminApi } from './client';
import {
    ErpDocumentFilterSuggestionsDocument,
    PowerOfAttorneyFilterSuggestionsDocument,
} from './generated/graphql';

type Lookup = (prefix: string, signal: AbortSignal) => Promise<string[]>;

// The server answers only from rows inside the caller's counterparty scope; abort drops the stale request.
export function erpDocumentSuggest(field: 'contract' | 'organization'): Lookup {
    return async (prefix, signal) => {
        const data = await adminApi(
            ErpDocumentFilterSuggestionsDocument,
            { field, prefix },
            { signal },
        );
        return data.erpDocumentFilterSuggestions;
    };
}

export function powerOfAttorneySuggest(field: 'holder' | 'contract'): Lookup {
    return async (prefix, signal) => {
        const data = await adminApi(
            PowerOfAttorneyFilterSuggestionsDocument,
            { field, prefix },
            { signal },
        );
        return data.powerOfAttorneyFilterSuggestions;
    };
}
