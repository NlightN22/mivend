import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { SalesDynamicsCardService, toGraphqlCard } from '@mivend/plugin-analytics';
import type { SalesDynamicsCardInput } from '@mivend/plugin-analytics';
import { ctxQueryBounded } from 'shared';

import { PartnerReadService } from './partner-read.service';

const MAX_COUNTERPARTIES = 10_000;

// The partner is read as one counterparty set of its visible open counterparties; hidden ones stay out and the card says so.
@Injectable()
export class PartnerSalesDynamicsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly cards: SalesDynamicsCardService,
    ) {}

    async query(
        ctx: RequestContext,
        partnerId: number,
        input: Omit<SalesDynamicsCardInput, 'counterpartyErpIds' | 'contractErpIds'>,
    ): Promise<unknown> {
        const [visible] = await this.partners.visibleIds(ctx, [partnerId]);
        const links = visible === undefined ? [] : await this.partners.visibleLinks(ctx, [visible]);
        const erpIds = await this.erpIds(
            ctx,
            links.map(l => l.counterpartyId),
        );
        const open = visible === undefined ? 0 : await this.openLinkCount(ctx, visible);
        const card = await this.cards.query(ctx, {
            ...input,
            counterpartyErpIds: erpIds,
            contractErpIds: [],
        });
        return toGraphqlCard(card, links.length < open);
    }

    private async erpIds(ctx: RequestContext, counterpartyIds: number[]): Promise<string[]> {
        if (counterpartyIds.length === 0) return [];
        const rows = await ctxQueryBounded<{ erpId: string }>(
            this.connection,
            ctx,
            `SELECT "erpId" FROM counterparty WHERE id = ANY($1::int[]) AND "erpId" IS NOT NULL`,
            [counterpartyIds],
            MAX_COUNTERPARTIES,
        );
        return rows.map(r => r.erpId);
    }

    private async openLinkCount(ctx: RequestContext, partnerId: number): Promise<number> {
        const rows = await ctxQueryBounded<{ total: string }>(
            this.connection,
            ctx,
            `SELECT count(*) AS total FROM partner_counterparty WHERE "validTo" IS NULL AND "partnerId" = $1`,
            [partnerId],
            1,
        );
        return Number(rows[0]?.total ?? 0);
    }
}
