import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPartnerCycleWindowMonth } from './entities/sales-partner-cycle-window-month.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { lastDayOf } from './cycle-window-rules';
import type { LineDraft } from './line-tree';

// A partner line added to a draft takes the window amount of its month instead of the typed one.
@Injectable()
export class CycleWindowFeedService {
    constructor(private readonly connection: TransactionalConnection) {}

    async feedNewLines(ctx: RequestContext, planId: number, fresh: LineDraft[]): Promise<void> {
        const partners = fresh.filter(line => line.kind === 'partner');
        if (partners.length === 0) return;
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: planId });
        if (!plan || plan.territoryId === null || plan.periodEnd !== lastDayOf(plan.periodStart))
            return;
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPartnerCycleWindowMonth),
            {
                where: {
                    territoryId: plan.territoryId,
                    month: plan.periodStart,
                    partnerUuid: In([...new Set(partners.map(line => line.subjectId))]),
                },
            },
            partners.length * 20 + 20,
        );
        const amounts = new Map(rows.map(row => [`${row.partnerUuid}|${row.metric}`, row.amount]));
        for (const line of partners) {
            const amount = amounts.get(`${line.subjectId}|${line.metric}`);
            if (amount === undefined) continue;
            line.targetAmount = amount;
            line.amount = amount;
        }
    }
}
