import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, withAggregateLock, type ProductRuleInput } from 'shared';

import { ProductScope } from '../entities/product-scope.entity';
import { ProductScopeVersion } from '../entities/product-scope-version.entity';
import { TerritoryRefusalError } from '../territory-errors';

export const scopeLockKey = (uuid: string): string => `product-scope:${uuid}`;

// A new pin names a published version of an active scope; the scope lock keeps retire from racing the pin.
@Injectable()
export class ScopePinService {
    constructor(private readonly connection: TransactionalConnection) {}

    async assertPinnable(
        ctx: RequestContext,
        added: readonly ProductRuleInput[],
        lock: boolean,
    ): Promise<void> {
        const pins = new Map<string, Set<number>>();
        for (const rule of added) {
            if (!rule.productScopeUuid) continue;
            const versions = pins.get(rule.productScopeUuid) ?? new Set<number>();
            versions.add(rule.scopeVersion as number);
            pins.set(rule.productScopeUuid, versions);
        }
        for (const uuid of [...pins.keys()].sort()) {
            const check = (txCtx: RequestContext): Promise<void> =>
                this.check(txCtx, uuid, [...(pins.get(uuid) as Set<number>)]);
            if (lock) await withAggregateLock(this.connection, ctx, scopeLockKey(uuid), check);
            else await check(ctx);
        }
    }

    private async check(ctx: RequestContext, uuid: string, versions: number[]): Promise<void> {
        const scope = await this.connection
            .getRepository(ctx, ProductScope)
            .findOne({ where: { uuid } });
        if (!scope) throw new TerritoryRefusalError('productScopeNotFound');
        if (scope.status === 'retired') throw new TerritoryRefusalError('productScopeRetired');
        const rows = await findBounded(this.connection.getRepository(ctx, ProductScopeVersion), {
            where: { scopeId: Number(scope.id) },
        });
        for (const version of versions) {
            const hit = rows.find(row => row.version === version);
            if (hit?.state !== 'published') {
                throw new TerritoryRefusalError('productScopeVersionNotPublished');
            }
        }
    }
}
