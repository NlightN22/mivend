import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { OrderService, RequestContext, TransactionalConnection } from '@vendure/core';
import { KEYSET_CEILING, findBounded } from 'shared';

import { LINE_DISCOUNT_RELATIONS, effectiveUnitPrice } from './line-discount.service';
import { PriceDecisionTrace } from './price-decision-trace.entity';

export interface DecisionTraceView {
    row: PriceDecisionTrace;
    isCurrentSet: boolean;
    matchesCurrentPrice: boolean;
    setMatchesCurrentPrices: boolean;
}

@Injectable()
export class PriceDecisionTraceReadService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
    ) {}

    // The newest set unless every set is asked for; the flags compare the stored unit price with the line's price now.
    async forOrder(
        ctx: RequestContext,
        orderId: ID,
        allSets: boolean,
    ): Promise<DecisionTraceView[]> {
        const repo = this.connection.getRepository(ctx, PriceDecisionTrace);
        const orderKey = Number(orderId);
        const newest = await repo.findOne({
            where: { orderId: orderKey },
            order: { confirmationNo: 'DESC' },
            select: { confirmationNo: true },
        });
        if (!newest) return [];
        const rows = await findBounded(
            repo,
            {
                where: allSets
                    ? { orderId: orderKey }
                    : { orderId: orderKey, confirmationNo: newest.confirmationNo },
                order: { confirmationNo: 'ASC', orderLineId: 'ASC' },
            },
            KEYSET_CEILING,
        );
        const order = await this.orderService.findOne(ctx, orderId, LINE_DISCOUNT_RELATIONS);
        const now = new Map((order?.lines ?? []).map(l => [Number(l.id), effectiveUnitPrice(l)]));
        const matches = (row: PriceDecisionTrace): boolean =>
            now.get(row.orderLineId) === row.storedUnitPrice;
        const setMatches = new Map<number, boolean>();
        for (const set of new Set(rows.map(r => r.confirmationNo))) {
            const inSet = rows.filter(r => r.confirmationNo === set);
            const covered = new Set(inSet.map(r => r.orderLineId));
            setMatches.set(
                set,
                inSet.every(matches) && [...now.keys()].every(id => covered.has(id)),
            );
        }
        return rows.map(row => ({
            row,
            isCurrentSet: row.confirmationNo === newest.confirmationNo,
            matchesCurrentPrice: matches(row),
            setMatchesCurrentPrices: setMatches.get(row.confirmationNo) ?? false,
        }));
    }
}
