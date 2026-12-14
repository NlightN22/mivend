export type SearchedScopeKind = 'partners' | 'counterparty-groups' | 'facet-values';

// Any one of these opens the directory search behind the picker of the scope kind.
const SEARCH_RIGHTS: Record<SearchedScopeKind, string[]> = {
    partners: ['ReadPartners'],
    'counterparty-groups': ['ReadCustomer', 'ReadCounterparty'],
    'facet-values': ['ReadCatalog', 'ReadProduct', 'ReadFacet'],
};

type HasPermission = (name: string) => boolean;

export const canSearchScope = (kind: string, has: HasPermission): boolean =>
    SEARCH_RIGHTS[kind as SearchedScopeKind]?.some(has) ?? true;

// The saved kind stays selectable without the right, so an existing scope is never forced away.
export const offeredScopeKinds = (kinds: string[], saved: string, has: HasPermission): string[] =>
    kinds.filter(kind => kind === saved || canSearchScope(kind, has));

export const lockedScopeKinds = (has: HasPermission): SearchedScopeKind[] =>
    (Object.keys(SEARCH_RIGHTS) as SearchedScopeKind[]).filter(kind => !canSearchScope(kind, has));
