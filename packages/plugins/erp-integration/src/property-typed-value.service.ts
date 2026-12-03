import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { ErpPropertyTypedValue } from './entities/erp-property-typed-value.entity';
import type { TypedValueRow } from './typed-value-rows';

// Owns the typed rows of a product; the lock is the one the facet relink takes for the same owner.
@Injectable()
export class PropertyTypedValueService {
    constructor(private readonly connection: TransactionalConnection) {}

    async replaceOwner(ctx: RequestContext, ownerId: string, rows: TypedValueRow[]): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            `product-properties:${ownerId}`,
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, ErpPropertyTypedValue);
                await repo.delete({ ownerId });
                if (rows.length > 0) await repo.insert(rows.map(row => ({ ownerId, ...row })));
            },
        );
    }
}
