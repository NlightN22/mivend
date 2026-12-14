import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { MECHANISM_TEMPLATE_CATALOG, catalogNameKey } from './mechanism-template-catalog';
import { templateDefinition } from './mechanism-template-validate';

@Injectable()
export class MechanismTemplateSeed implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        await this.seed(RequestContext.empty());
    }

    // Server and workers start together, so the whole pass runs under one lock.
    async seed(ctx: RequestContext): Promise<void> {
        await withAggregateLock(this.connection, ctx, 'mechanism-template-seed', async txCtx => {
            for (const t of MECHANISM_TEMPLATE_CATALOG) {
                const rows = await ctxQuery<
                    Array<{ uuid: string; number: string | null; mechanics: string[] }>
                >(
                    this.connection,
                    txCtx,
                    `SELECT uuid, number, mechanics FROM rebate_template WHERE key = $1 ORDER BY version LIMIT 1`,
                    [t.key],
                );
                const values = [JSON.stringify(t.mechanics), JSON.stringify(t.documentKinds)];
                if (rows.length === 0) {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `INSERT INTO rebate_template (uuid, key, version, number, "nameKey", status, "publishedAt", mechanics,
                                "documentKinds", definition)
                         VALUES (gen_random_uuid(), $1, 1, $2, $3, $4::varchar,
                                 CASE WHEN $4::varchar = 'published' THEN now() END, $5, $6, $7)`,
                        [
                            t.key,
                            await this.numbering.next(txCtx, 'mechanism-template'),
                            catalogNameKey(t.key),
                            t.status,
                            ...values,
                            JSON.stringify(templateDefinition({ ...t, name: null, purpose: null })),
                        ],
                    );
                } else if (rows[0].number === null) {
                    // A row from before templates were managed: its definition stays, the new columns are filled.
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE rebate_template SET number = $2, mechanics = $3, "documentKinds" = $4 WHERE key = $1`,
                        [t.key, await this.numbering.next(txCtx, 'mechanism-template'), ...values],
                    );
                }
            }
        });
    }
}
