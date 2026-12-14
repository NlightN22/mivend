import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertWithinCeiling, ctxQuery, likeTerm } from 'shared';

export interface ScopeValueOption {
    id: string;
    label: string;
}

const TAKE = 30;

// Regions have no directory API of their own; `counterparty.region` stores the ERP region id.
export async function searchScopeRegions(
    connection: TransactionalConnection,
    ctx: RequestContext,
    search: string,
): Promise<ScopeValueOption[]> {
    const text = search.trim().slice(0, 200);
    if (!text) return [];
    return ctxQuery<ScopeValueOption[]>(
        connection,
        ctx,
        `SELECT "entityId" AS id, "name" AS label FROM region_record
           WHERE NOT "isDeleted" AND "name" ILIKE $1 ORDER BY "name", "entityId" LIMIT ${TAKE}`,
        [likeTerm(text)],
    );
}

// Fixed label queries per directory; `$1` is the list of stored values as text.
const LABEL_SQL: Record<string, string> = {
    'counterparty.member': `SELECT id::text AS id, "shortName" AS label FROM counterparty WHERE id::text = ANY($1)`,
    'partner.member': `SELECT id::text AS id, "name" AS label FROM partner WHERE id::text = ANY($1)`,
    'counterparty.group': `SELECT "erpId" AS id, "name" AS label FROM counterparty_group_erp WHERE "erpId" = ANY($1)`,
    'partner.group': `SELECT "erpId" AS id, "name" AS label FROM counterparty_group_erp WHERE "erpId" = ANY($1)`,
    'counterparty.territory': `SELECT id::text AS id, "name" AS label FROM territory WHERE id::text = ANY($1)`,
    'counterparty.region': `SELECT "entityId" AS id, "name" AS label FROM region_record WHERE "entityId" = ANY($1)`,
    'product.member': `SELECT DISTINCT ON ("baseId") "baseId"::text AS id, "name" AS label FROM product_translation
        WHERE "baseId"::text = ANY($1) ORDER BY "baseId", id`,
    'product.brand': `SELECT id::text AS id, "name" AS label FROM manufacturer WHERE id::text = ANY($1)`,
    'product.category': `SELECT DISTINCT ON ("baseId") "baseId"::text AS id, "name" AS label FROM collection_translation
        WHERE "baseId"::text = ANY($1) ORDER BY "baseId", id`,
};

export const MAX_LABELLED_VALUES = 200;

// Names of the values a saved scope stores, so an editor never shows bare ids.
export async function scopeValueLabels(
    connection: TransactionalConnection,
    ctx: RequestContext,
    sliceKey: string,
    ids: readonly string[],
): Promise<ScopeValueOption[]> {
    const sql = LABEL_SQL[sliceKey];
    if (!sql || ids.length === 0) return [];
    assertWithinCeiling([...ids], MAX_LABELLED_VALUES);
    return ctxQuery<ScopeValueOption[]>(connection, ctx, sql, [[...ids]]);
}
