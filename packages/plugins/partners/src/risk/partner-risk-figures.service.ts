import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyFinanceService, FINANCE_MAX_COUNTERPARTIES } from '@mivend/plugin-settlement';
import { ctxQueryBounded } from 'shared';

import type { RiskFigures } from './risk-calculation';

// Figures for the calculated level: read by the system, not filtered by any viewer's scope.
@Injectable()
export class PartnerRiskFiguresService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly finance: CounterpartyFinanceService,
    ) {}

    async read(ctx: RequestContext, partnerId: number): Promise<RiskFigures> {
        const [partner] = await ctxQueryBounded<{ limit: string | null }>(
            this.connection,
            ctx,
            `SELECT "creditLimitAmount" AS "limit" FROM "partner" WHERE "id" = $1`,
            [partnerId],
            1,
        );
        const links = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT "counterpartyId" AS id FROM "partner_counterparty" WHERE "partnerId" = $1 AND "validTo" IS NULL`,
            [partnerId],
            FINANCE_MAX_COUNTERPARTIES,
        );
        const batch = await this.finance.read(
            ctx,
            links.map(l => String(l.id)),
        );
        const currency = ctx.channel.defaultCurrencyCode;
        const figures = batch.rows.flatMap(r => r.figures.filter(f => f.currency === currency));
        const used = figures.reduce((sum, f) => sum + Math.max(f.balanceMinor, 0), 0);
        const overdue = figures.reduce((sum, f) => sum + f.overdueMinor, 0);
        const limitMinor = partner?.limit ? Math.round(Number(partner.limit) * 100) : 0;
        return {
            utilizationPercent: limitMinor > 0 ? (used / limitMinor) * 100 : null,
            overduePercent: used > 0 ? (overdue / used) * 100 : null,
        };
    }
}
