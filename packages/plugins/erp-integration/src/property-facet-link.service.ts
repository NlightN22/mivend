import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    CHARACTERISTIC_FACET_PREFIX,
    ctxQuery,
    ctxQueryBounded,
    findBounded,
    withAggregateLock,
} from 'shared';
import { In } from 'typeorm';

import { CharacteristicFacetService, pairKey } from './characteristic-facet.service';
import { ErpProperty } from './entities/erp-property.entity';
import { ErpPropertyValue } from './entities/erp-property-value.entity';
import { ErpPropertyValueSet } from './entities/erp-property-value-set.entity';
import { LIST_READ_CEILING } from './read-ceilings';
import { referencedIds, resolveSetFacets } from './property-facet-resolver';
import type { PropertyDef, ValueDef } from './property-facet-resolver';

// Keeps the characteristic facet values of a product equal to what its stored property set
// resolves to now; run again whenever the set, a definition or the product changes.
@Injectable()
export class PropertyFacetLinkService {
    constructor(
        private connection: TransactionalConnection,
        private facets: CharacteristicFacetService,
    ) {}

    // Returns how many links it had to add or remove (0 when the product was already right).
    async relinkOwner(ctx: RequestContext, ownerId: string): Promise<number> {
        try {
            return await this.relinkLocked(ctx, ownerId);
        } catch (error) {
            // A rolled-back transaction may have taken the cached facet values with it.
            this.facets.forgetKnown();
            throw error;
        }
    }

    private async relinkLocked(ctx: RequestContext, ownerId: string): Promise<number> {
        if (await this.nothingToDo(ctx, ownerId)) return 0;
        return withAggregateLock(
            this.connection,
            ctx,
            `product-properties:${ownerId}`,
            async txCtx => {
                const set = await this.connection
                    .getRepository(txCtx, ErpPropertyValueSet)
                    .findOne({ where: { ownerId } });
                const productId = await this.findProductId(txCtx, ownerId);
                if (productId === undefined) return 0;
                const desired = await this.desiredValueIds(txCtx, set?.rows ?? []);
                const current = await this.currentValueIds(txCtx, productId);
                const add = [...desired].filter(id => !current.has(id)).map(Number);
                const remove = [...current].filter(id => !desired.has(id)).map(Number);
                if (add.length > 0) {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `INSERT INTO product_facet_values_facet_value ("productId", "facetValueId")
                         SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
                        [productId, add],
                    );
                }
                if (remove.length > 0) {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `DELETE FROM product_facet_values_facet_value
                          WHERE "productId" = $1 AND "facetValueId" = ANY($2::int[])`,
                        [productId, remove],
                    );
                }
                return add.length + remove.length;
            },
        );
    }

    // Without a stored set there is only something to do when the product still carries characteristic links;
    // checked before taking the lock because most products have no set.
    private async nothingToDo(ctx: RequestContext, ownerId: string): Promise<boolean> {
        const hasSet = await this.connection
            .getRepository(ctx, ErpPropertyValueSet)
            .findOne({ where: { ownerId }, select: { id: true } });
        if (hasSet) return false;
        const productId = await this.findProductId(ctx, ownerId);
        if (productId === undefined) return true;
        return (await this.currentValueIds(ctx, productId)).size === 0;
    }

    private async desiredValueIds(
        ctx: RequestContext,
        rows: ErpPropertyValueSet['rows'],
    ): Promise<Set<string>> {
        if (rows.length === 0) return new Set();
        const { propertyIds, valueIds } = referencedIds(rows);
        const values = await this.loadValues(ctx, valueIds);
        const members = [...values.values()].flatMap(v => v.memberIds ?? []);
        for (const [id, def] of await this.loadValues(ctx, members)) values.set(id, def);
        const properties = await this.loadProperties(ctx, propertyIds);
        const pairs = resolveSetFacets(rows, properties, values);
        const ids = await this.facets.valueIds(ctx, pairs);
        return new Set(pairs.map(p => String(ids.get(pairKey(p)))));
    }

    private async loadValues(ctx: RequestContext, ids: string[]): Promise<Map<string, ValueDef>> {
        if (ids.length === 0) return new Map();
        const found = await findBounded(
            this.connection.getRepository(ctx, ErpPropertyValue),
            { where: { entityId: In(ids) } },
            LIST_READ_CEILING,
        );
        return new Map(
            found.map(v => [
                v.entityId,
                { name: v.name, isActive: v.isActive, memberIds: v.memberIds },
            ]),
        );
    }

    private async loadProperties(
        ctx: RequestContext,
        ids: string[],
    ): Promise<Map<string, PropertyDef>> {
        const found = await findBounded(
            this.connection.getRepository(ctx, ErpProperty),
            { where: { entityId: In(ids) } },
            LIST_READ_CEILING,
        );
        return new Map(found.map(p => [p.entityId, { name: p.name, isActive: p.isActive }]));
    }

    // Raw numeric id on purpose: a stringified id makes TypeORM insert a duplicate Product (#144).
    private async findProductId(ctx: RequestContext, externalId: string): Promise<ID | undefined> {
        const [found] = await ctxQuery<Array<{ id: ID }>>(
            this.connection,
            ctx,
            `SELECT p.id FROM product p WHERE p."customFieldsExternalid" = $1`,
            [externalId],
        );
        return found?.id;
    }

    private async currentValueIds(ctx: RequestContext, productId: ID): Promise<Set<string>> {
        const rows = await ctxQueryBounded<{ id: ID }>(
            this.connection,
            ctx,
            `SELECT fv.id FROM product_facet_values_facet_value l
               JOIN facet_value fv ON fv.id = l."facetValueId"
               JOIN facet f ON f.id = fv."facetId"
              WHERE l."productId" = $1 AND f.code LIKE $2`,
            [productId, `${CHARACTERISTIC_FACET_PREFIX}%`],
            LIST_READ_CEILING,
        );
        return new Set(rows.map(r => String(r.id)));
    }
}
