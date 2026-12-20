import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { RebateBasis } from './rebate-basis';
import { basePeriodOf } from './rebate-base-period';
import { countedSince } from './rebate-measure';
import { RebateFactPort } from './rebate-fact-source';
import { effectiveBase, GROWTH_SOURCE, type GrowthBaseFigure } from './rebate-growth';
import { scopeOwnerOf } from './rebate-turnover-filter';

interface BaseRow {
    baseFrom: string;
    baseTo: string;
    baseAmount: string;
    minimumBase: string | null;
    effectiveBase: string;
    basePeriod: string;
    dataDate: Date;
    source: string;
}

const COLUMNS = `"baseFrom"::text, "baseTo"::text, "baseAmount"::text, "minimumBase"::text, "effectiveBase"::text, "basePeriod", "dataDate", source`;

const figureOf = (row: BaseRow): GrowthBaseFigure => ({
    base: Number(row.baseAmount),
    minimumBase: row.minimumBase === null ? null : Number(row.minimumBase),
    effective: Number(row.effectiveBase),
    baseFrom: row.baseFrom,
    baseTo: row.baseTo,
    basePeriod: row.basePeriod,
    dataDate: row.dataDate.toISOString(),
    source: row.source,
});

// The comparison figure is read from the analytics fact once, after its interval ended, and kept; a repeat run reuses it.
@Injectable()
export class RebateGrowthBaseService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    async stored(
        ctx: RequestContext,
        agreementUuid: string,
        from: string,
        to: string,
    ): Promise<GrowthBaseFigure | null> {
        const [row] = await ctxQuery<BaseRow[]>(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} FROM rebate_growth_base WHERE "agreementUuid" = $1 AND "periodFrom" = $2 AND "periodTo" = $3 LIMIT 1`,
            [agreementUuid, from, to],
        );
        return row ? figureOf(row) : null;
    }

    // The stored figure, else a fresh read of an ended interval; null while the interval is open or the source unknown.
    // Runs under the agreement lock; the unique interval key makes a parallel insert a no-op.
    async fix(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
        today: string = new Date().toISOString().slice(0, 10),
    ): Promise<GrowthBaseFigure | null> {
        const existing = await this.stored(ctx, basis.uuid, from, to);
        if (existing || to >= today) return existing;
        const read = await this.read(ctx, basis, from, to);
        if (!read) return null;
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO rebate_growth_base ("agreementUuid", "periodFrom", "periodTo", "baseFrom", "baseTo", "baseAmount", "minimumBase",
                    "effectiveBase", "basePeriod", currency, "dataDate", source)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT ("agreementUuid", "periodFrom", "periodTo") DO NOTHING`,
            this.params(basis, from, to, read),
        );
        return this.stored(ctx, basis.uuid, from, to);
    }

    // The manager's explicit re-read at review: replaces the stored figure with a fresh one; null when the source is unknown.
    async reread(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
    ): Promise<GrowthBaseFigure | null> {
        const read = await this.read(ctx, basis, from, to);
        if (!read) return null;
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO rebate_growth_base ("agreementUuid", "periodFrom", "periodTo", "baseFrom", "baseTo", "baseAmount", "minimumBase",
                    "effectiveBase", "basePeriod", currency, "dataDate", source)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT ("agreementUuid", "periodFrom", "periodTo") DO UPDATE SET "baseFrom" = EXCLUDED."baseFrom",
                    "baseTo" = EXCLUDED."baseTo", "baseAmount" = EXCLUDED."baseAmount", "minimumBase" = EXCLUDED."minimumBase",
                    "effectiveBase" = EXCLUDED."effectiveBase", "basePeriod" = EXCLUDED."basePeriod",
                    currency = EXCLUDED.currency, "dataDate" = EXCLUDED."dataDate", source = EXCLUDED.source, "updatedAt" = now()`,
            this.params(basis, from, to, read),
        );
        return this.stored(ctx, basis.uuid, from, to);
    }

    private params(
        basis: RebateBasis,
        from: string,
        to: string,
        read: GrowthBaseFigure,
    ): Array<string | number | Date | null> {
        return [
            basis.uuid,
            from,
            to,
            read.baseFrom,
            read.baseTo,
            read.base,
            read.minimumBase,
            read.effective,
            read.basePeriod,
            basis.currency,
            new Date(read.dataDate),
            read.source,
        ];
    }

    private async read(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
    ): Promise<GrowthBaseFigure | null> {
        const terms = basis.growth;
        if (!terms) return null;
        const last = basis.exitedOn && basis.exitedOn < to ? basis.exitedOn : to;
        const period = basePeriodOf(terms.basePeriod, countedSince(from, basis.countedFrom), last);
        const turnover = await this.facts.turnover(
            ctx,
            basis.partnerUuid,
            basis.currency,
            period.from,
            period.to,
            scopeOwnerOf(basis),
        );
        if (!turnover) return null;
        return {
            base: turnover.amount,
            minimumBase: terms.minimumBase,
            effective: effectiveBase(turnover.amount, terms.minimumBase),
            baseFrom: period.from,
            baseTo: period.to,
            basePeriod: terms.basePeriod,
            dataDate: turnover.dataDate.toISOString(),
            source: GROWTH_SOURCE,
        };
    }
}
