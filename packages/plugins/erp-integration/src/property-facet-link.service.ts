import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { Product, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    CHARACTERISTIC_FACET_PREFIX,
    ctxQuery,
    ctxQueryBounded,
    findBounded,
    getRawManyBounded,
    withAggregateLock,
} from 'shared';
import { In } from 'typeorm';

import { CharacteristicFacetService, pairKey } from './characteristic-facet.service';
import { ErpProperty } from './entities/erp-property.entity';
import { ErpPropertyValue } from './entities/erp-property-value.entity';
import { ErpPropertyValueSet } from './entities/erp-property-value-set.entity';
import { BACKFILL_CEILING, LIST_READ_CEILING } from './read-ceilings';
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

    async relinkOwner(ctx: RequestContext, ownerId: string): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            `product-properties:${ownerId}`,
            async txCtx => {
                const productId = await this.findProductId(txCtx, ownerId);
                if (productId === undefined) return;
                const set = await this.connection
                    .getRepository(txCtx, ErpPropertyValueSet)
                    .findOne({ where: { ownerId } });
                const desired = await this.desiredValueIds(txCtx, set?.rows ?? []);
                const current = await this.currentValueIds(txCtx, productId);
                const add = [...desired].filter(id => !current.has(id)).map(Number);
                const remove = [...current].filter(id => !desired.has(id)).map(Number);
                if (add.length === 0 && remove.length === 0) return;
                await this.connection
                    .getRepository(txCtx, Product)
                    .createQueryBuilder()
                    .relation(Product, 'facetValues')
                    .of(productId)
                    .addAndRemove(add, remove);
            },
        );
    }

    // Owners whose stored set mentions a changed definition (jsonb containment, GIN-indexed).
    async relinkReferencing(
        ctx: RequestContext,
        ref: { propertyId: string } | { valueId: string },
    ): Promise<void> {
        const rows = await getRawManyBounded<{ ownerId: string }>(
            this.connection
                .getRepository(ctx, ErpPropertyValueSet)
                .createQueryBuilder('s')
                .select('s.ownerId', 'ownerId')
                .where('s.rows @> :ref::jsonb', { ref: JSON.stringify([ref]) }),
            BACKFILL_CEILING,
        );
        for (const { ownerId } of rows) await this.relinkOwner(ctx, ownerId);
    }

    // A value is mentioned by sets directly and through the multiple values it is a member of.
    async relinkReferencingValue(ctx: RequestContext, valueId: string): Promise<void> {
        const multiples = await getRawManyBounded<{ entityId: string }>(
            this.connection
                .getRepository(ctx, ErpPropertyValue)
                .createQueryBuilder('v')
                .select('v.entityId', 'entityId')
                .where('v.memberIds @> :ref::jsonb', { ref: JSON.stringify([valueId]) }),
            BACKFILL_CEILING,
        );
        for (const id of [valueId, ...multiples.map(m => m.entityId)]) {
            await this.relinkReferencing(ctx, { valueId: id });
        }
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
