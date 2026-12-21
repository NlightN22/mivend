import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AssortmentItemRef } from './rebate-assortment';
import type { RebateBasis } from './rebate-basis';
import { allocateAcross, formatQuantity, mergeSalesLines } from './rebate-line-allocation';
import { RebateSalesLinesPort, type SalesLine } from './rebate-sales-lines';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { countedSince } from './rebate-measure';
import { commitmentGoods } from './rebate-fulfilment';
import { isWeighed, judgedByWeight } from './rebate-volume';

export const MAX_SETTLEMENT_LINES = 100_000;
const INSERT_BATCH = 5000;
const BASE_DOCUMENT_BATCH = 1000;
const MAX_BASE_DOCUMENT_BATCHES = 20;
const dayAfter = (day: string): string =>
    new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

// A rebate judged in kilograms neither pays for nor recovers goods without a weight.
const counts = (basis: RebateBasis, line: SalesLine): boolean =>
    !judgedByWeight(basis) || isWeighed(line);

// The breakdown of a settlement by ERP document and product, and its allocation of the payable amount.
@Injectable()
export class RebateSettlementLinesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateSalesLinesPort,
    ) {}

    // Positive sale lines of the period (null: the source cannot say, an empty list: no sales).
    async saleLines(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
    ): Promise<SalesLine[] | null> {
        const rows = await this.port.lines(ctx, scopeOwnerOf(basis), {
            partnerUuid: basis.partnerUuid,
            currency: basis.currency,
            from: countedSince(from, basis.countedFrom),
            to,
            goods: commitmentGoods(basis.commitmentTerms),
        });
        if (!rows) return null;
        const lines = mergeSalesLines(
            rows.filter(r => r.documentType === 'sale' && counts(basis, r)),
        )
            .filter(l => l.baseAmount > 0)
            .map(l => (l.quantity !== null && l.quantity <= 0 ? { ...l, quantity: null } : l));
        return lines.length > MAX_SETTLEMENT_LINES ? null : lines;
    }

    // From the day after the previous regular settlement, so a skipped period's sales are covered too.
    async saleLinesOfPeriod(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
        exceptUuid: string | null,
    ): Promise<SalesLine[] | null> {
        const [previous] = await ctxQuery<Array<{ periodTo: string | null }>>(
            this.connection,
            ctx,
            `SELECT MAX("periodTo")::text AS "periodTo" FROM rebate_settlement
              WHERE "agreementUuid" = $1 AND kind = 'regular' AND "periodTo" < $3::date AND ($2::uuid IS NULL OR uuid <> $2)`,
            [basis.uuid, exceptUuid, to],
        );
        const start = previous?.periodTo ? dayAfter(previous.periodTo) : basis.periodFrom;
        return this.saleLines(ctx, basis, start < from ? start : from, to);
    }

    // Per item, its lines over the interval, signed (the quantity may be null when the source cannot say).
    itemLines(
        ctx: RequestContext,
        basis: RebateBasis,
        from: string,
        to: string,
        items: AssortmentItemRef[],
    ): Promise<SalesLine[][] | null> {
        return this.port.itemLines(
            ctx,
            scopeOwnerOf(basis),
            {
                partnerUuid: basis.partnerUuid,
                currency: basis.currency,
                from: countedSince(from, basis.countedFrom),
                to,
            },
            items,
        );
    }

    // Returns dated after the settled period that name a realization from `realizedFrom` (the agreement start by default) up to its end.
    async returnLines(
        ctx: RequestContext,
        basis: RebateBasis,
        settledTo: string,
        today: string,
        realizedFrom: string = countedSince(basis.periodFrom, basis.countedFrom),
    ): Promise<SalesLine[] | null> {
        const owner = scopeOwnerOf(basis);
        const base = {
            partnerUuid: basis.partnerUuid,
            currency: basis.currency,
            goods: commitmentGoods(basis.commitmentTerms),
        };
        const later = await this.port.lines(ctx, owner, {
            ...base,
            from: dayAfter(settledTo),
            to: today,
        });
        if (!later) return null;
        const returns = later.filter(
            r =>
                r.documentType === 'return' &&
                r.baseDocumentId &&
                r.baseAmount < 0 &&
                counts(basis, r),
        );
        const ids = [...new Set(returns.map(r => r.baseDocumentId as string))];
        if (ids.length > BASE_DOCUMENT_BATCH * MAX_BASE_DOCUMENT_BATCHES) return null;
        const settled = new Set<string>();
        for (let i = 0; i < ids.length; i += BASE_DOCUMENT_BATCH) {
            const found = await this.port.lines(ctx, owner, {
                ...base,
                from: realizedFrom,
                to: settledTo,
                documentIds: ids.slice(i, i + BASE_DOCUMENT_BATCH),
            });
            if (!found) return null;
            for (const row of found) if (row.documentType === 'sale') settled.add(row.documentId);
        }
        const lines = mergeSalesLines(returns.filter(r => settled.has(r.baseDocumentId as string)));
        return lines.length > MAX_SETTLEMENT_LINES ? null : lines;
    }

    // Allocates the signed total by absolute base amount; idempotent by settlement, document and product.
    async store(
        ctx: RequestContext,
        settlementUuid: string,
        lines: SalesLine[],
        total: number,
    ): Promise<void> {
        const rebate = allocateAcross(
            total,
            lines.map(l => Math.abs(l.baseAmount)),
        );
        for (let i = 0; i < lines.length; i += INSERT_BATCH) {
            const part = lines.slice(i, i + INSERT_BATCH);
            await ctxQuery(
                this.connection,
                ctx,
                `INSERT INTO rebate_settlement_line ("settlementUuid", "documentId", "documentType", "documentDate", "documentNumber", "baseDocumentId", "productErpId", quantity, "baseAmount", "rebateAmount")
                 SELECT $1::uuid, * FROM unnest($2::text[], $3::text[], $4::date[], $5::text[], $6::text[], $7::text[], $8::numeric[], $9::bigint[], $10::bigint[])
                 ON CONFLICT ("settlementUuid", "documentId", "productErpId") DO NOTHING`,
                [
                    settlementUuid,
                    part.map(l => l.documentId),
                    part.map(l => l.documentType),
                    part.map(l => l.documentDate),
                    part.map(l => l.documentNumber),
                    part.map(l => l.baseDocumentId),
                    part.map(l => l.productErpId),
                    part.map(l => formatQuantity(l.quantity)),
                    part.map(l => String(l.baseAmount)),
                    rebate.slice(i, i + INSERT_BATCH).map(String),
                ],
            );
        }
    }

    // The payable amount changed before confirmation (an adjustment): the same lines, a new split.
    async reallocate(ctx: RequestContext, settlementUuid: string, total: number): Promise<void> {
        const rows = await ctxQuery<Array<{ id: number; base: string }>>(
            this.connection,
            ctx,
            `SELECT id, "baseAmount"::text AS base FROM rebate_settlement_line WHERE "settlementUuid" = $1
              ORDER BY "documentId" COLLATE "C", "productErpId" COLLATE "C" LIMIT ${MAX_SETTLEMENT_LINES + 1}`,
            [settlementUuid],
        );
        if (rows.length === 0 || rows.length > MAX_SETTLEMENT_LINES) return;
        const rebate = allocateAcross(
            total,
            rows.map(r => Math.abs(Number(r.base))),
        );
        for (let i = 0; i < rows.length; i += INSERT_BATCH) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE rebate_settlement_line l SET "rebateAmount" = v.amount, "updatedAt" = now()
                   FROM unnest($1::int[], $2::bigint[]) AS v(id, amount) WHERE l.id = v.id`,
                [
                    rows.slice(i, i + INSERT_BATCH).map(r => r.id),
                    rebate.slice(i, i + INSERT_BATCH).map(String),
                ],
            );
        }
    }

    async removeAll(ctx: RequestContext, settlementUuid: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `DELETE FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
            [settlementUuid],
        );
    }

    // Documents and products the earlier recoveries of one settlement already withheld.
    async recoveredKeys(ctx: RequestContext, originalUuid: string): Promise<Set<string>> {
        const rows = await ctxQuery<Array<{ documentId: string; productErpId: string }>>(
            this.connection,
            ctx,
            `SELECT l."documentId", l."productErpId" FROM rebate_settlement_line l
               JOIN rebate_settlement r ON r.uuid = l."settlementUuid"
              WHERE r.kind = 'recovery' AND r."correctsSettlementUuid" = $1 LIMIT ${MAX_SETTLEMENT_LINES + 1}`,
            [originalUuid],
        );
        return new Set(rows.map(r => `${r.documentId}|${r.productErpId}`));
    }
}
