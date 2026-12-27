import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { CounterpartyService } from './counterparty.service';
import { TradingPointChange } from './entities/trading-point-change.entity';

// Reads of the customer's pending edits; the decision comes from the approvals service.
@Injectable()
export class TradingPointChangeService {
    constructor(
        private connection: TransactionalConnection,
        private counterparties: CounterpartyService,
    ) {}

    findPending(ctx: RequestContext, tradingPointId: ID): Promise<TradingPointChange | null> {
        return this.connection
            .getRepository(ctx, TradingPointChange)
            .findOne({ where: { tradingPointId: String(tradingPointId), status: 'pending' } });
    }

    async listPending(ctx: RequestContext): Promise<TradingPointChange[]> {
        const qb = this.connection
            .getRepository(ctx, TradingPointChange)
            .createQueryBuilder('c')
            .where('c.status = :status', { status: 'pending' });
        const visible = await this.counterparties.visibleErpIdsSql(ctx, true);
        if (visible) {
            qb.andWhere(
                `c."counterpartyId" IN (SELECT cp.id::varchar FROM counterparty cp WHERE cp."erpId" IN (${visible.sql}))`,
                visible.params,
            );
        }
        return qb.orderBy('c.id', 'ASC').take(200).getMany();
    }
}
