import { createHash } from 'node:crypto';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { SLICES } from './slices/slice-registry';
import type { SliceDefinition } from './slices/slice-definition';

export interface CatalogSlice {
    key: string;
    nameKey: string;
    subject: string;
    context: string;
    valueType: string;
    unit: string | null;
    operators: string[];
    source: string;
    access: string | null;
    freshness: string;
    freshnessMaxAgeHours: number | null;
    missingMeaning: string;
    definitionVersion: number;
}

const COLUMNS = `key, "nameKey", subject, context, "valueType", unit, operators, source, access,
    freshness, "freshnessMaxAgeHours", "missingMeaning", "definitionVersion"`;

export const hashDefinition = (def: SliceDefinition): string =>
    createHash('sha256').update(JSON.stringify(def)).digest('hex');

// The code owns the definitions; the table keeps what each key meant at each version.
@Injectable()
export class SliceCatalogService implements OnApplicationBootstrap {
    constructor(private readonly connection: TransactionalConnection) {}

    async onApplicationBootstrap(): Promise<void> {
        await this.sync(RequestContext.empty());
    }

    async sync(ctx: RequestContext): Promise<void> {
        await withAggregateLock(this.connection, ctx, 'commercial-scope:catalog', async txCtx => {
            const repo = this.connection.getRepository(txCtx, 'Channel');
            const stored = await ctxQueryBounded<{
                key: string;
                definitionHash: string;
                definitionVersion: number;
            }>(
                this.connection,
                txCtx,
                `SELECT key, "definitionHash", "definitionVersion" FROM scope_slice`,
                [],
                1000,
            );
            const known = new Map(stored.map(row => [row.key, row]));
            const changed = SLICES.map(def => ({ def, hash: hashDefinition(def) })).filter(
                ({ def, hash }) => known.get(def.key)?.definitionHash !== hash,
            );
            const rows = changed.map(({ def, hash }) => ({
                key: def.key,
                nameKey: def.nameKey,
                subject: def.subject,
                context: def.context,
                valueType: def.valueType,
                unit: def.unit,
                operators: def.operators,
                source: def.source,
                access: def.access,
                freshness: def.freshness,
                freshnessMaxAgeHours: def.freshnessMaxAgeHours,
                missingMeaning: def.missingMeaning,
                definitionVersion: (known.get(def.key)?.definitionVersion ?? 0) + 1,
                definitionHash: hash,
                definition: def,
            }));
            if (rows.length > 0) {
                await repo.query(
                    `INSERT INTO scope_slice_version ("sliceKey", "definitionVersion", definition)
                     SELECT x.key, x."definitionVersion", x.definition
                       FROM jsonb_to_recordset($1::jsonb) AS x(key text, "definitionVersion" int, definition jsonb)
                     ON CONFLICT DO NOTHING`,
                    [JSON.stringify(rows)],
                );
                await repo.query(
                    `INSERT INTO scope_slice (${COLUMNS}, "definitionHash", "isActive")
                     SELECT x.key, x."nameKey", x.subject, x.context, x."valueType", x.unit, x.operators, x.source,
                            x.access, x.freshness, x."freshnessMaxAgeHours", x."missingMeaning",
                            x."definitionVersion", x."definitionHash", true
                       FROM jsonb_to_recordset($1::jsonb) AS x(key text, "nameKey" text, subject text, context text,
                            "valueType" text, unit text, operators text[], source text, access text, freshness text,
                            "freshnessMaxAgeHours" int, "missingMeaning" text, "definitionVersion" int, "definitionHash" text)
                     ON CONFLICT (key) DO UPDATE SET "nameKey" = EXCLUDED."nameKey", subject = EXCLUDED.subject,
                        context = EXCLUDED.context, "valueType" = EXCLUDED."valueType", unit = EXCLUDED.unit,
                        operators = EXCLUDED.operators, source = EXCLUDED.source, access = EXCLUDED.access,
                        freshness = EXCLUDED.freshness, "freshnessMaxAgeHours" = EXCLUDED."freshnessMaxAgeHours",
                        "missingMeaning" = EXCLUDED."missingMeaning", "definitionVersion" = EXCLUDED."definitionVersion",
                        "definitionHash" = EXCLUDED."definitionHash", "isActive" = true, "updatedAt" = now()`,
                    [JSON.stringify(rows)],
                );
            }
            await repo.query(
                `UPDATE scope_slice SET "isActive" = false, "updatedAt" = now()
                  WHERE "isActive" AND NOT (key = ANY($1))`,
                [SLICES.map(def => def.key)],
            );
        });
    }

    async list(ctx: RequestContext, context?: string | null): Promise<CatalogSlice[]> {
        const rows = await ctxQueryBounded<CatalogSlice>(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} FROM scope_slice WHERE "isActive" AND ($1::text IS NULL OR context = $1) ORDER BY key`,
            [context ?? null],
        );
        return rows;
    }

    async versions(ctx: RequestContext, keys: readonly string[]): Promise<Map<string, number>> {
        const rows = await ctxQueryBounded<{ key: string; definitionVersion: number }>(
            this.connection,
            ctx,
            `SELECT key, "definitionVersion" FROM scope_slice WHERE key = ANY($1)`,
            [keys],
        );
        return new Map(rows.map(row => [row.key, row.definitionVersion]));
    }
}
