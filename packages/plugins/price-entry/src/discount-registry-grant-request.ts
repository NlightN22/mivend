import type { ID } from '@vendure/common/lib/shared-types';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import type { DiscountRegistryStatus } from './discount-registry-entry.entity';

export function markGrantRequestEntry(
    connection: TransactionalConnection,
    ctx: RequestContext,
    grantRequestId: ID,
    status: Exclude<DiscountRegistryStatus, 'pending'>,
    discountRuleId?: ID,
): Promise<void> {
    return withAggregateLock(
        connection,
        ctx,
        `discount-registry-grant-request:${String(grantRequestId)}`,
        async txCtx => {
            const repo = connection.getRepository(txCtx, DiscountRegistryEntry);
            const entry = await repo.findOne({ where: { grantRequestId: String(grantRequestId) } });
            if (!entry) return;
            entry.status = status;
            if (discountRuleId !== undefined) entry.discountRuleId = String(discountRuleId);
            await repo.save(entry);
        },
    );
}
