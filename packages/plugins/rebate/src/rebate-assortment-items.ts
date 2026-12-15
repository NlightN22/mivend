import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { categoryErpIdFromSlug, categorySlug, ctxQuery } from 'shared';

import {
    MAX_ASSORTMENT_ITEMS,
    type AssortmentItem,
    type AssortmentKind,
    type AssortmentTerms,
} from './rebate-assortment';

// An item is named by the entity picked in the portal or, for one already on the document, by its ERP id.
export interface AssortmentItemInput {
    kind: string;
    entityId?: string | null;
    erpId?: string | null;
}

export interface AssortmentInput {
    target: number;
    items: AssortmentItemInput[];
}

interface Found {
    id: string;
    erp: string | null;
    name: string | null;
}

const PREFERRED = `ORDER BY ("languageCode" = 'ru') DESC LIMIT 1`;

const SQL: Record<AssortmentKind, string> = {
    product: `SELECT p.id::text AS id, p."customFieldsExternalid" AS erp,
            (SELECT name FROM product_translation WHERE "baseId" = p.id ${PREFERRED}) AS name
        FROM product p WHERE p."deletedAt" IS NULL AND (p.id::text = $1 OR p."customFieldsExternalid" = $2) LIMIT 1`,
    brand: `SELECT id::text AS id, "externalId" AS erp, name FROM manufacturer
        WHERE id::text = $1 OR "externalId" = $2 LIMIT 1`,
    category: `SELECT "baseId"::text AS id, slug AS erp, name FROM collection_translation
        WHERE "baseId"::text = $1 OR slug = $2 ${PREFERRED}`,
};

async function findItem(
    connection: TransactionalConnection,
    ctx: RequestContext,
    input: AssortmentItemInput,
): Promise<AssortmentItem | null> {
    const kind = input.kind as AssortmentKind;
    if (!(kind in SQL)) return null;
    const byErp = input.entityId ? null : (input.erpId ?? null);
    const stored = byErp !== null && kind === 'category' ? categorySlug(byErp) : byErp;
    const [row] = await ctxQuery<Found[]>(connection, ctx, SQL[kind], [
        input.entityId ?? null,
        stored,
    ]);
    if (!row) return null;
    const erpId = kind === 'category' ? categoryErpIdFromSlug(row.erp ?? '') : row.erp;
    return erpId ? { kind, erpId, name: row.name ?? erpId } : null;
}

// The name and the ERP id always come from the catalog; null marks an item the catalog does not know.
export async function resolveAssortment(
    connection: TransactionalConnection,
    ctx: RequestContext,
    input: AssortmentInput | null | undefined,
): Promise<{ terms: AssortmentTerms | null; unknown: boolean }> {
    if (!input) return { terms: null, unknown: false };
    const items: AssortmentItem[] = [];
    let unknown = false;
    // One past the limit is enough for the validator to refuse the list.
    for (const item of input.items.slice(0, MAX_ASSORTMENT_ITEMS + 1)) {
        const found = await findItem(connection, ctx, item);
        if (found) items.push(found);
        else unknown = true;
    }
    return { terms: { target: input.target, items }, unknown };
}
