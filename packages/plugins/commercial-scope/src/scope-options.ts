import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertWithinCeiling, ctxQuery, derivedMembershipSql, likeTerm } from 'shared';

import { bindNarrowing, ScopeVisibility, type Narrowing } from './scope-visibility';

export interface ScopeValueOption {
    id: string;
    label: string;
}

const TAKE = 30;
export const MAX_LABELLED_VALUES = 200;

type Limit = 'none' | 'counterparty' | 'partner' | 'group' | 'region' | 'territory';

// Fixed queries per directory; `$1` is the list of stored values as text, `{seen}` the visibility condition.
const LABELS: Record<string, { sql: string; limit: Limit }> = {
    'counterparty.member': {
        limit: 'counterparty',
        sql: `SELECT c.id::text AS id, c."shortName" AS label FROM counterparty c WHERE c.id::text = ANY($1){seen}`,
    },
    'counterparty.partner': {
        limit: 'partner',
        sql: `SELECT p.id::text AS id, p."name" AS label FROM partner p WHERE p.id::text = ANY($1){seen}`,
    },
    'partner.member': {
        limit: 'partner',
        sql: `SELECT p.id::text AS id, p."name" AS label FROM partner p WHERE p.id::text = ANY($1){seen}`,
    },
    'counterparty.group': { limit: 'group', sql: '' },
    'partner.group': { limit: 'group', sql: '' },
    'counterparty.territory': {
        limit: 'territory',
        sql: `SELECT t.id::text AS id, t."name" AS label FROM territory t WHERE t.id::text = ANY($1){seen}`,
    },
    'counterparty.region': {
        limit: 'region',
        sql: `SELECT r."entityId" AS id, r."name" AS label FROM region_record r WHERE r."entityId" = ANY($1){seen}`,
    },
    'product.member': {
        limit: 'none',
        sql: `SELECT DISTINCT ON ("baseId") "baseId"::text AS id, "name" AS label FROM product_translation
            WHERE "baseId"::text = ANY($1) ORDER BY "baseId", id`,
    },
    'product.brand': {
        limit: 'none',
        sql: `SELECT id::text AS id, "name" AS label FROM manufacturer WHERE id::text = ANY($1)`,
    },
    'product.category': {
        limit: 'none',
        sql: `SELECT DISTINCT ON ("baseId") "baseId"::text AS id, "name" AS label FROM collection_translation
            WHERE "baseId"::text = ANY($1) ORDER BY "baseId", id`,
    },
};

const GROUP_LABELS = `SELECT g."erpId" AS id, g."name" AS label FROM counterparty_group_erp g
    WHERE g."erpId" = ANY($1){seen}`;

// What a counterparty-bound directory value must be attached to, over the visible counterparties `c`.
const attached = (limit: 'group' | 'region' | 'territory', seen: string): string => {
    if (limit === 'region') {
        return `r."entityId" IN (SELECT c."regionId" FROM counterparty c WHERE ${seen})`;
    }
    if (limit === 'territory') {
        return `t.id IN (SELECT tm."territoryId" FROM (${derivedMembershipSql()}) tm
            JOIN counterparty c ON c.id = tm."counterpartyId" WHERE ${seen})`;
    }
    // A group is visible when a visible counterparty is in it or in one of its subgroups.
    return `g."erpId" IN (WITH RECURSIVE up("gid") AS (
            SELECT c."erpGroupLabel" FROM counterparty c WHERE ${seen}
            UNION
            SELECT x."parentId" FROM up JOIN counterparty_group_erp x ON x."erpId" = up."gid")
        SELECT "gid" FROM up)`;
};

// Reads the pickers and stored values need, narrowed to what the caller may see.
@Injectable()
export class ScopeOptionsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly visibility: ScopeVisibility,
    ) {}

    // Regions have no directory API of their own; `counterparty.region` stores the ERP region id.
    async regions(ctx: RequestContext, search: string): Promise<ScopeValueOption[]> {
        const text = search.trim().slice(0, 200);
        if (!text) return [];
        const values: unknown[] = [likeTerm(text)];
        const seen = await this.condition(ctx, 'region', values);
        return ctxQuery<ScopeValueOption[]>(
            this.connection,
            ctx,
            `SELECT r."entityId" AS id, r."name" AS label FROM region_record r
               WHERE NOT r."isDeleted" AND r."name" ILIKE $1${seen}
               ORDER BY r."name", r."entityId" LIMIT ${TAKE}`,
            values,
        );
    }

    // Names of the values a saved scope stores, so an editor never shows bare ids.
    async labels(
        ctx: RequestContext,
        sliceKey: string,
        ids: readonly string[],
    ): Promise<ScopeValueOption[]> {
        const entry = LABELS[sliceKey];
        if (!entry || ids.length === 0) return [];
        assertWithinCeiling([...ids], MAX_LABELLED_VALUES);
        const values: unknown[] = [[...ids]];
        const seen = await this.condition(ctx, entry.limit, values);
        const sql = entry.limit === 'group' ? GROUP_LABELS : entry.sql;
        return ctxQuery<ScopeValueOption[]>(
            this.connection,
            ctx,
            sql.replace('{seen}', () => seen),
            values,
        );
    }

    private async condition(ctx: RequestContext, limit: Limit, values: unknown[]): Promise<string> {
        if (limit === 'none') return '';
        const narrowing: Narrowing | null =
            limit === 'partner'
                ? await this.visibility.partner(ctx, 'p.id')
                : await this.visibility.counterparty(ctx, 'c.id');
        if (!narrowing) return '';
        const seen = bindNarrowing(narrowing, values);
        return limit === 'counterparty' || limit === 'partner'
            ? ` AND (${seen})`
            : ` AND ${attached(limit, seen)}`;
    }
}
