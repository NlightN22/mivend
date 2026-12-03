import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { CHARACTERISTIC_FACET_PREFIX, ctxQuery } from 'shared';

import { ErpPropertyValueSet } from './entities/erp-property-value-set.entity';
import { PropertyFacetLinkService } from './property-facet-link.service';
import { loggerCtx } from './types';

export const PATROL_SLICE_SIZE = 300;

// Re-checks every stored set against the facet links one slice at a time (the property streams have no
// upstream summary to reconcile with) and removes characteristic links of products that have no set.
@Injectable()
export class PropertyLinkPatrolService {
    private afterId = 0;
    private checked = 0;
    private corrected = 0;
    private failed = 0;

    constructor(
        private connection: TransactionalConnection,
        private links: PropertyFacetLinkService,
    ) {}

    async patrol(ctx: RequestContext, size = PATROL_SLICE_SIZE): Promise<number> {
        const owners = await this.connection
            .getRepository(ctx, ErpPropertyValueSet)
            .createQueryBuilder('s')
            .select(['s.id', 's.ownerId'])
            .where('s.id > :after', { after: this.afterId })
            .orderBy('s.id', 'ASC')
            .take(size)
            .getMany();
        let fixed = 0;
        for (const owner of owners) {
            try {
                fixed += await this.links.relinkOwner(ctx, owner.ownerId);
            } catch (error) {
                this.failed += 1;
                Logger.warn(
                    `property link patrol skipped ${owner.ownerId}: ${String(error)}`,
                    loggerCtx,
                );
            }
            this.afterId = Number(owner.id);
        }
        this.checked += owners.length;
        this.corrected += fixed;
        if (owners.length < size) this.finishCycle(await this.removeOrphanLinks(ctx));
        return fixed;
    }

    // Characteristic links of a product that has no stored set (a set that arrived empty is deleted).
    private async removeOrphanLinks(ctx: RequestContext): Promise<number> {
        const rows = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `WITH gone AS (
               DELETE FROM product_facet_values_facet_value l
                USING product p, facet_value fv, facet f
                WHERE l."productId" = p.id AND fv.id = l."facetValueId" AND f.id = fv."facetId"
                  AND f.code LIKE $1
                  AND NOT EXISTS (SELECT 1 FROM erp_property_value_set s
                                   WHERE s."ownerId" = p."customFieldsExternalid")
                RETURNING 1)
             SELECT count(*)::int AS n FROM gone`,
            [`${CHARACTERISTIC_FACET_PREFIX}%`],
        );
        return rows[0]?.n ?? 0;
    }

    private finishCycle(orphans: number): void {
        const fixed = this.corrected + orphans;
        const message = `property link patrol cycle: ${this.checked} owners checked, ${fixed} links corrected (${orphans} orphan), ${this.failed} failed`;
        if (fixed > 0 || this.failed > 0) Logger.warn(message, loggerCtx);
        else Logger.verbose(message, loggerCtx);
        this.afterId = 0;
        this.checked = 0;
        this.corrected = 0;
        this.failed = 0;
    }
}
