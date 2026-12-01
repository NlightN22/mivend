import type { ID } from '@vendure/common/lib/shared-types';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import type { DiscountRegistryStatus } from './discount-registry-entry.entity';
import type { DiscountRegistryEntryInput } from './discount-registry.service';

export interface BackfillItem {
    approvalRequestId: ID | null;
    discountRuleId: ID | null;
    status: 'pending' | 'rejected' | 'materialized';
    input: Omit<DiscountRegistryEntryInput, 'approvalRequestId'>;
}

export async function backfillEntry(
    connection: TransactionalConnection,
    ctx: RequestContext,
    item: BackfillItem,
    deps: {
        names: (ids: string[] | null) => Promise<string | null>;
        number: () => Promise<string>;
    },
): Promise<void> {
    const repo = connection.getRepository(ctx, DiscountRegistryEntry);
    const lookupKey = item.approvalRequestId
        ? { approvalRequestId: String(item.approvalRequestId) }
        : { discountRuleId: String(item.discountRuleId) };
    const existing = await repo.findOne({ where: lookupKey });
    const fields = {
        approvalRequestId: item.approvalRequestId ? String(item.approvalRequestId) : null,
        ruleErpId: item.approvalRequestId ? `portal-${String(item.approvalRequestId)}` : null,
        discountRuleId: item.discountRuleId ? String(item.discountRuleId) : null,
        status: item.status,
        priceTypeCode: item.input.priceTypeCode,
        facetCode: item.input.facetCode,
        facetValueCode: item.input.facetValueCode,
        percent: item.input.percent,
        validFrom: item.input.validFrom,
        validTo: item.input.validTo,
        justification: item.input.justification,
        counterpartyIds: item.input.counterpartyIds,
        customerNamesForSearch: await deps.names(item.input.counterpartyIds),
    };
    if (existing) {
        Object.assign(existing, fields);
        await repo.save(existing);
    } else {
        await repo.save(repo.create({ ...fields, number: await deps.number() }));
    }
}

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
