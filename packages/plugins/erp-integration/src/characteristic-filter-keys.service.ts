import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CHARACTERISTIC_FACET_PREFIX, ctxQueryBounded } from 'shared';

import { classifyKeys } from './characteristic-filter-keys';
import type {
    CharacteristicFilterKey,
    ReferenceKeyAggregate,
    TypedKeyAggregate,
} from './characteristic-filter-keys';
import { LIST_READ_CEILING } from './read-ceilings';

const SAMPLES_PER_KEY = 5;

@Injectable()
export class CharacteristicFilterKeysService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(ctx: RequestContext): Promise<CharacteristicFilterKey[]> {
        const [typed, references, samples] = await Promise.all([
            this.typedAggregates(ctx),
            this.referenceAggregates(ctx),
            this.textSamples(ctx),
        ]);
        return classifyKeys(typed, references, samples);
    }

    private typedAggregates(ctx: RequestContext): Promise<TypedKeyAggregate[]> {
        return ctxQueryBounded<TypedKeyAggregate>(
            this.connection,
            ctx,
            `SELECT p.name AS key,
                    count(DISTINCT t."ownerId")::int AS count,
                    count(*) FILTER (WHERE t.kind = 'number')::int AS numbers,
                    count(*) FILTER (WHERE t.kind = 'boolean')::int AS bools,
                    count(*) FILTER (WHERE t.kind = 'text')::int AS texts,
                    count(*) FILTER (WHERE t.kind = 'text'
                                     AND lower(t."textValue") IN ('true', 'false'))::int AS "boolTexts",
                    min(t."numberValue") AS min,
                    max(t."numberValue") AS max
               FROM erp_property_typed_value t
               JOIN erp_property p ON p."entityId" = t."propertyId" AND p."isActive"
              WHERE btrim(p.name) <> ''
              GROUP BY p.name`,
            [],
            LIST_READ_CEILING,
        );
    }

    private referenceAggregates(ctx: RequestContext): Promise<ReferenceKeyAggregate[]> {
        return ctxQueryBounded<ReferenceKeyAggregate>(
            this.connection,
            ctx,
            `SELECT substr(f.code, $2) AS key, count(DISTINCT l."productId")::int AS count
               FROM facet f
               JOIN facet_value fv ON fv."facetId" = f.id
               JOIN product_facet_values_facet_value l ON l."facetValueId" = fv.id
              WHERE f.code LIKE $1
              GROUP BY f.code`,
            [`${CHARACTERISTIC_FACET_PREFIX}%`, CHARACTERISTIC_FACET_PREFIX.length + 1],
            LIST_READ_CEILING,
        );
    }

    private async textSamples(ctx: RequestContext): Promise<Map<string, string[]>> {
        const rows = await ctxQueryBounded<{ key: string; value: string }>(
            this.connection,
            ctx,
            `SELECT key, value FROM (
               SELECT p.name AS key, t."textValue" AS value,
                      row_number() OVER (PARTITION BY p.name ORDER BY t."textValue") AS rn
                 FROM (SELECT DISTINCT "propertyId", "textValue" FROM erp_property_typed_value
                        WHERE kind = 'text') t
                 JOIN erp_property p ON p."entityId" = t."propertyId" AND p."isActive"
                WHERE btrim(p.name) <> '') ranked
              WHERE rn <= ${SAMPLES_PER_KEY}`,
            [],
            LIST_READ_CEILING * SAMPLES_PER_KEY,
        );
        const samples = new Map<string, string[]>();
        for (const { key, value } of rows) samples.set(key, [...(samples.get(key) ?? []), value]);
        return samples;
    }
}
