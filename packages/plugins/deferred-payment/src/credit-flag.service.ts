import { Injectable } from '@nestjs/common';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { ID, Payment, RequestContext, TransactionalConnection } from '@vendure/core';

import {
    CREDIT_LIMIT_EXCEEDED_KEY,
    CREDIT_OVERDUE_KEY,
    CtxLoader,
    getRawManyBounded,
} from 'shared';

import { UNCONFIRMED_ERP_STATUSES_SQL } from './open-deferred-exposure.service';

const MAX_COUNTERPARTIES = 5000;
const flaggedBy = (...keys: string[]): string =>
    `p.state IN ('Authorized', 'Settled') AND (${keys
        .map(key => `p.metadata::jsonb -> 'public' ->> '${key}' = 'true'`)
        .join(' OR ')})`;
const EXCEEDED_SQL = flaggedBy(CREDIT_LIMIT_EXCEEDED_KEY);
const OVERDUE_SQL = flaggedBy(CREDIT_OVERDUE_KEY);
const HELD_SQL = flaggedBy(CREDIT_LIMIT_EXCEEDED_KEY, CREDIT_OVERDUE_KEY);

@Injectable()
export class CreditFlagService {
    private flagged = new CtxLoader<boolean>((ctx, keys) =>
        this.loadFlagged(ctx, keys, EXCEEDED_SQL),
    );
    private overdue = new CtxLoader<boolean>((ctx, keys) =>
        this.loadFlagged(ctx, keys, OVERDUE_SQL),
    );

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly orderVisibilityService: OrderVisibilityService,
    ) {}

    // Order lists resolve this per row; one request-scoped query answers all of them.
    isOrderFlagged(ctx: RequestContext, orderId: ID): Promise<boolean> {
        return this.flagged.load(ctx, orderId);
    }

    isOrderOverdueHeld(ctx: RequestContext, orderId: ID): Promise<boolean> {
        return this.overdue.load(ctx, orderId);
    }

    private async loadFlagged(
        ctx: RequestContext,
        keys: readonly string[],
        flaggedSql: string,
    ): Promise<boolean[]> {
        const qb = this.connection
            .getRepository(ctx, Payment)
            .createQueryBuilder('p')
            .select('p."orderId"', 'orderId')
            .distinct(true)
            .where('p."orderId" IN (:...orderIds)', { orderIds: keys.map(Number) })
            .andWhere(flaggedSql);
        const rows = await getRawManyBounded<{ orderId: number | string }>(
            qb,
            Math.max(1, keys.length),
        );
        const flagged = new Set(rows.map(row => String(row.orderId)));
        return keys.map(key => flagged.has(key));
    }

    // Counterparties of in-scope, still-unconfirmed orders held for an excess over the limit or for overdue debt.
    async flaggedCounterpartyIds(ctx: RequestContext): Promise<string[]> {
        const qb = await this.orderVisibilityService.buildReadableOrdersQuery(ctx);
        const alias = `"${qb.alias}"`;
        const rows = await getRawManyBounded<{ counterpartyId: string }>(
            qb
                .select('customer."customFieldsCounterpartyid"', 'counterpartyId')
                .distinct(true)
                .orderBy()
                .andWhere(`${alias}.state <> 'Cancelled'`)
                .andWhere(`${alias}."customFieldsErpstatus" IN (${UNCONFIRMED_ERP_STATUSES_SQL})`)
                .andWhere('customer."customFieldsCounterpartyid" IS NOT NULL')
                .andWhere(
                    `EXISTS (SELECT 1 FROM payment p WHERE p."orderId" = ${alias}.id AND ${HELD_SQL})`,
                ),
            MAX_COUNTERPARTIES,
        );
        return rows.map(row => row.counterpartyId).filter(id => id !== '');
    }
}
