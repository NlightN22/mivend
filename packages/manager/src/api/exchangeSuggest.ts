import { adminApi } from './client';
import { IntegrationEventFilterSuggestionsDocument } from './generated/graphql';

export type ExchangeSuggestList = 'inbox' | 'outbox';

// Registered stream and event type names; abort drops the stale keystroke's request.
export function exchangeSuggest(
    list: ExchangeSuggestList,
): (prefix: string, signal: AbortSignal) => Promise<string[]> {
    return async (prefix, signal) => {
        const data = await adminApi(
            IntegrationEventFilterSuggestionsDocument,
            { list, prefix },
            { signal },
        );
        return data.integrationEventFilterSuggestions;
    };
}
