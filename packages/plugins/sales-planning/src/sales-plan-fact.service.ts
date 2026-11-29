import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { OrderAnalyticsService, SalesAnalyticsService } from '@mivend/plugin-analytics';

import { SalesPlan } from './entities/sales-plan.entity';
import {
    factOfLines,
    minorByDimension,
    type FactAmountRow,
    type FactTable,
} from './sales-plan-fact-calc';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import type { PlanBasis } from './types';

export interface SalesPlanFactRowDto {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    computedAt: Date;
}

export interface SalesPlanFactDto {
    versionId: string;
    basis: PlanBasis;
    rows: SalesPlanFactRowDto[];
}

// The one analytics measure wired today; a metric whose factSource is anything else has no fact.
const TURNOVER_SOURCE = 'turnover';

// Plan against fact: nothing is stored, a figure the analytics service cannot return is null, never zero.
@Injectable()
export class SalesPlanFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: SalesPlanReadService,
        private readonly lines: SalesPlanLinesService,
        private readonly orders: OrderAnalyticsService,
        private readonly sales: SalesAnalyticsService,
    ) {}

    async fact(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number | null,
        mayReadFact: boolean,
    ): Promise<SalesPlanFactDto> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const { version, shown, visibility } = view;
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const shownIds = new Set(shown.map(line => line.id as number));
        const reported = shown.filter(line =>
            parentLineId === null
                ? line.parentLineId === null || !shownIds.has(line.parentLineId)
                : line.parentLineId === parentLineId,
        );
        const sources = new Map(
            (await this.read.metrics(ctx)).map(metric => [metric.code, metric.factSource]),
        );
        const withFact = (line: { metric: string; id: number | string }): boolean =>
            mayReadFact &&
            sources.get(line.metric) === TURNOVER_SOURCE &&
            visibility.inScope.has(line.id as number);
        const turnoverLines = shown.filter(line => withFact(line));
        const { from, to } = periodBounds(plan.periodStart, plan.periodEnd, businessTimeZone());
        const managers = turnoverLines.some(line => line.kind !== 'customer')
            ? await this.byDimension(ctx, version.basis, 'manager', from, to)
            : null;
        const customers = turnoverLines.some(line => line.kind === 'customer')
            ? await this.byDimension(ctx, version.basis, 'customer', from, to)
            : null;
        const fact = factOfLines(
            turnoverLines.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            })),
            managers,
            customers,
        );
        const computedAt = new Date();
        return {
            versionId: String(versionId),
            basis: version.basis,
            rows: reported.map(line => {
                const value = withFact(line) ? (fact.get(line.id as number) ?? null) : null;
                return {
                    lineId: String(line.id),
                    metric: line.metric,
                    plan: line.amount,
                    fact: value,
                    gap: value === null ? null : value - line.amount,
                    computedAt,
                };
            }),
        };
    }

    // Null when the analytics service answers anything but a result.
    private async byDimension(
        ctx: RequestContext,
        basis: PlanBasis,
        by: 'manager' | 'customer',
        from: Date,
        to: Date,
    ): Promise<FactTable | null> {
        const common = { from, to, granularity: 'NONE' as const, timeZone: businessTimeZone() };
        if (basis === 'orders') {
            const result = await this.orders.query(ctx, {
                ...common,
                dimension: by === 'manager' ? 'COUNTERPARTY_MANAGER' : 'CUSTOMER',
            });
            if (result.state !== 'OK') return null;
            return {
                values: minorByDimension(
                    result.rows.map(row => ({
                        dimensionId: row.dimensionId,
                        currency: row.currency,
                        amount: row.turnover,
                    })),
                ),
                complete: !result.limitedToVisibleCustomers,
            };
        }
        const result = await this.sales.query(ctx, {
            ...common,
            dimension: by === 'manager' ? 'COUNTERPARTY_MANAGER' : 'COUNTERPARTY',
        });
        if (result.state !== 'OK') return null;
        const rows: FactAmountRow[] = result.rows.map(row => ({
            dimensionId: row.dimensionId,
            currency: row.currency,
            amount: row.netSales.amount,
        }));
        return { values: minorByDimension(rows), complete: !result.limitedToVisibleCustomers };
    }
}
