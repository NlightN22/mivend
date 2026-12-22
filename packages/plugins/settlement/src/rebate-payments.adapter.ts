import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import { RebatePaymentPort, type RebatePaymentSource } from '@mivend/plugin-rebate';
import { ctxQuery, ctxQueryBounded, toAlphaCurrency } from 'shared';

import { AGING_CTE } from './settlement-shop.sql';
import { PAID_AGING_CTE } from './rebate-paid-aging.sql';

const COUNTERPARTIES_SQL = `SELECT DISTINCT pc."counterpartyId" AS id FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId" WHERE p.uuid = $1`;

// The existing ageing closes the oldest debt first, so a sale is paid for what its entries no longer have open.
@Injectable()
export class RebatePaymentsAdapter implements RebatePaymentSource, OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebatePaymentPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async paidShares(
        ctx: RequestContext,
        partnerUuid: string,
        documentIds: string[],
    ): Promise<Map<string, number>> {
        const shares = new Map<string, number>();
        if (documentIds.length === 0) return shares;
        const totals = new Map<string, { amount: number; open: number }>();
        for (const counterpartyId of await this.counterparties(ctx, partnerUuid)) {
            const rows = await ctxQuery<Array<{ erpId: string; amount: string; open: string }>>(
                this.connection,
                ctx,
                `WITH ${PAID_AGING_CTE}
                 SELECT d."erpId", SUM(e."amountMinor")::text AS amount, SUM(COALESCE(aged.open, 0))::text AS open
                   FROM settlement_document_entry e
                   JOIN settlement_document d ON d.id = e."documentId"
                   LEFT JOIN aged ON aged.id = e.id
                  WHERE d."erpId" = ANY($2::text[]) AND e."amountMinor" > 0
                    AND e."counterpartyId" = $1 AND e.id IN (SELECT id FROM ent) GROUP BY d."erpId"`,
                [counterpartyId, documentIds],
            );
            for (const row of rows) {
                const sum = totals.get(row.erpId) ?? { amount: 0, open: 0 };
                sum.amount += Number(row.amount);
                sum.open += Number(row.open);
                totals.set(row.erpId, sum);
            }
        }
        for (const [erpId, sum] of totals) {
            if (sum.amount > 0) shares.set(erpId, 1 - Math.min(sum.open / sum.amount, 1));
        }
        return shares;
    }

    async overdueDebt(ctx: RequestContext, partnerUuid: string, currency: string): Promise<number> {
        let overdue = 0;
        for (const counterpartyId of await this.counterparties(ctx, partnerUuid)) {
            const rows = await ctxQueryBounded<{ currency: string; overdue: string }>(
                this.connection,
                ctx,
                `WITH ${AGING_CTE}
                 SELECT bal.currency, COALESCE(SUM(aged.open) FILTER (WHERE aged.due < now()), 0)::text AS overdue
                   FROM aged JOIN bal ON bal.org = aged.org AND bal.ctr = aged.ctr GROUP BY bal.currency`,
                [counterpartyId],
                100,
            );
            for (const row of rows) {
                if (toAlphaCurrency(String(row.currency)) === currency)
                    overdue += Number(row.overdue);
            }
        }
        return overdue;
    }

    private async counterparties(ctx: RequestContext, partnerUuid: string): Promise<number[]> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            COUNTERPARTIES_SQL,
            [partnerUuid],
        );
        return rows.map(r => r.id);
    }
}
