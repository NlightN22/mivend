import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import type { ProductRuleRow } from 'shared';

import { ProductScopeReadService } from '../product-scope/product-scope-read.service';

// The one seam that turns a pinned rule into the rows of its pinned scope version, dated by the rule's own period.
@Injectable()
export class ProductRuleRowsService {
    constructor(private readonly scopes: ProductScopeReadService) {}

    async expand<T extends ProductRuleRow>(ctx: RequestContext, rows: readonly T[]): Promise<T[]> {
        if (!rows.some(row => row.productScopeUuid)) return [...rows];
        const scopeRows = new Map<
            string,
            { exclude: boolean; filter: ProductRuleRow['filter'] }[]
        >();
        for (const row of rows) {
            if (!row.productScopeUuid) continue;
            const key = `${row.productScopeUuid}@${row.scopeVersion}`;
            if (scopeRows.has(key)) continue;
            const hit = await this.scopes.resolveVersion(
                ctx,
                row.productScopeUuid,
                row.scopeVersion as number,
            );
            if (!hit) throw new Error(`Product scope pin ${key} cannot be resolved`);
            scopeRows.set(
                key,
                hit.rules.map(rule => ({ exclude: rule.exclude, filter: rule.filter })),
            );
        }
        return rows.flatMap(row =>
            row.productScopeUuid
                ? (scopeRows.get(`${row.productScopeUuid}@${row.scopeVersion}`) ?? []).map(
                      rule => ({
                          ...row,
                          exclude: rule.exclude,
                          filter: rule.filter,
                          productScopeUuid: null,
                          scopeVersion: null,
                          fromScope: true,
                      }),
                  )
                : [row],
        );
    }
}
