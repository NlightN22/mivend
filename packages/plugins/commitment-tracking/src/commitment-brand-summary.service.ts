import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { ctxQueryBounded, localIsoDay } from 'shared';

import {
    rollUpBrands,
    type BrandCommitmentRow,
    type BrandCommitmentSummary,
} from './commitment-brand-rollup';

export const BRAND_SUMMARY_MAX_COMMITMENTS = 500;

// Only live commitments count, as in the per-counterparty summary; the brand name is the manufacturer directory's.
const BRAND_SQL = `SELECT cc.scope, cc."brandManufacturerId", m.name AS "brandName", cc."productCategoryId",
        cc.kind, COALESCE(c.currency, '') AS currency, cc.target::text AS target, f.consumed::text AS consumed, f.state,
        COALESCE(f.unreachable, false) AS unreachable, f.ratio::text AS ratio, f."evaluatedAt",
        f."leftOut" IS NOT NULL AS "hasLeftOut"
   FROM contract_commitment cc
   JOIN contract c ON c.id = cc."contractId" AND c."isActive"
   JOIN counterparty p ON p.id::text = c."counterpartyId" AND p."isActive"
   LEFT JOIN contract_commitment_fact f ON f."commitmentId" = cc.id
   LEFT JOIN manufacturer m ON m."externalId" = cc."brandManufacturerId"
  WHERE cc."isActive" AND c."counterpartyId" = $1
    AND COALESCE(cc."validFrom", c."validFrom") <= $2::date
    AND COALESCE(cc."validTo", c."validTo") >= $2::date`;

@Injectable()
export class CommitmentBrandSummaryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    // One bounded read for one counterparty; a hidden counterparty reads as having none.
    async summarize(
        ctx: RequestContext,
        counterpartyId: string,
        now: Date = new Date(),
    ): Promise<BrandCommitmentSummary[]> {
        const id = String(counterpartyId);
        const visible = await this.counterparties.visibleIdsAmong(ctx, [id], true);
        if (visible.length === 0) return [];
        const rows = await ctxQueryBounded<BrandCommitmentRow>(
            this.connection,
            ctx,
            BRAND_SQL,
            [id, localIsoDay(now)],
            BRAND_SUMMARY_MAX_COMMITMENTS,
        );
        return rollUpBrands(rows);
    }
}
