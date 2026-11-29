import type { FilterColumn, FilterOperator, FilterSuggest } from './filterBuilderTypes';

export interface ReferenceColumnDeclaration {
    key: string;
    label: string;
    // Server-backed lookup inside the viewer's scope; picked values are the names it returns.
    lookup: FilterSuggest;
    serverField?: string;
    // false: the column is the pick-from-lookup picker only, without the typed-name "contains".
    contains?: boolean;
    // Mark the column as nullable: the picker offers "Not specified".
    nullable?: boolean;
    // Offer "is not one of" only where the server can exclude.
    exclude?: boolean;
    // Offer "in group" / "not in group" over a hierarchical catalog; the lookup returns group tokens.
    groups?: { lookup: FilterSuggest };
    tokenValues?: boolean;
}

const TOKEN_SEPARATOR = ':';

// A picked group travels as `id:path`: the id goes to the server, the path is what people read.
// The id is escaped so an id holding a colon (a label used as id) never moves the separator.
export const groupToken = (id: string, path: string): string =>
    `${id.replace(/%/g, '%25').replace(/:/g, '%3A')}${TOKEN_SEPARATOR}${path}`;

export const groupTokenId = (token: string): string =>
    (token.split(TOKEN_SEPARATOR, 1)[0] ?? '').replace(/%3A/g, ':').replace(/%25/g, '%');

export function groupTokenName(token: string): string {
    const at = token.indexOf(TOKEN_SEPARATOR);
    return at < 0 ? token : token.slice(at + 1);
}

// One declaration per reference-data column: contains (typed name), pick-from-lookup and group operators.
export function referenceColumn(decl: ReferenceColumnDeclaration): FilterColumn {
    const operators: FilterOperator[] = ['in'];
    if (decl.exclude) operators.push('notIn');
    if (decl.groups) operators.push('inGroup', ...(decl.exclude ? (['notInGroup'] as const) : []));
    if (decl.contains !== false) operators.push('contains');
    return {
        key: decl.key,
        label: decl.label,
        type: 'reference',
        operators,
        serverField: decl.serverField,
        nullable: decl.nullable,
        suggest: decl.lookup,
        groupSuggest: decl.groups?.lookup,
        tokenValues: decl.tokenValues,
    };
}
