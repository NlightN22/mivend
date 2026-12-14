import { listFilterClause, type ListQueryConfig } from './list-filter-engine';

const MAX_OWNERS = 5_000;

export interface OwnershipClause {
    sql: string;
    params: Record<string, unknown>;
}

// "Mine" and "department" of a registry: ANDed to whatever the list already allows, so it can only narrow. Null ids is
// "all available"; an empty list matches nothing.
export function ownershipClause(
    ownerSql: string,
    ownerIds: string[] | null,
): OwnershipClause | null {
    if (ownerIds === null) return null;
    if (ownerIds.length === 0) return { sql: 'false', params: {} };
    const config: ListQueryConfig = {
        fields: { owner: { kind: 'string', sql: ownerSql, operators: ['in'] } },
        sortable: [],
        paramPrefix: 'own',
        defaultSql: ownerSql,
        tiebreakerSql: ownerSql,
        allowOr: false,
        limits: { maxConditions: 1, maxValues: MAX_OWNERS, maxTextLength: 200 },
    };
    const built = listFilterClause(config, { owner: { in: ownerIds } });
    return built ?? { sql: 'false', params: {} };
}
