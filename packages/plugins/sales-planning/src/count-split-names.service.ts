import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CATEGORY_SLUG_PREFIX, ctxQueryBounded } from 'shared';

import { SalesPlanNamesService } from './sales-plan-names.service';

export type CountSplitKind = 'brand' | 'productCategory' | 'manager';

export const MAX_SPLIT_VALUES = 5_000;

interface NameRow {
    id: string;
    name: string | null;
}

// Display names for the ERP ids of a split dimension; an id without a name is absent from the map.
@Injectable()
export class CountSplitNamesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly names: SalesPlanNamesService,
    ) {}

    async of(
        ctx: RequestContext,
        kind: CountSplitKind,
        ids: readonly string[],
    ): Promise<Map<string, string>> {
        if (ids.length === 0) return new Map();
        if (kind === 'manager') {
            const found = await this.names.subjects(
                ctx,
                ids.map(subjectId => ({ kind: 'manager' as const, subjectId })),
            );
            return new Map(
                ids.flatMap(id =>
                    found.has(`manager:${id}`) ? [[id, found.get(`manager:${id}`) as string]] : [],
                ),
            );
        }
        const rows =
            kind === 'brand'
                ? await ctxQueryBounded<NameRow>(
                      this.connection,
                      ctx,
                      `SELECT "externalId" AS id, "name" FROM "manufacturer" WHERE "externalId" = ANY($1)`,
                      [ids],
                      MAX_SPLIT_VALUES,
                  )
                : await ctxQueryBounded<NameRow>(
                      this.connection,
                      ctx,
                      `SELECT DISTINCT ON (t."slug") substr(t."slug", $2) AS id, t."name"
                         FROM "collection_translation" t WHERE t."slug" = ANY($1)
                        ORDER BY t."slug", t."languageCode"`,
                      [
                          ids.map(id => `${CATEGORY_SLUG_PREFIX}${id}`),
                          CATEGORY_SLUG_PREFIX.length + 1,
                      ],
                      MAX_SPLIT_VALUES,
                  );
        return new Map(rows.flatMap(r => (r.name ? [[r.id, r.name] as [string, string]] : [])));
    }
}
