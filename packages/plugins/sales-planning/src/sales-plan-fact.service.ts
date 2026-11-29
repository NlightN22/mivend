import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { OrderAnalyticsService, SalesAnalyticsService } from '@mivend/plugin-analytics';

import { SalesPlan } from './entities/sales-plan.entity';
import { factOfLines, minorByDimension, type FactAmountRow } from './sales-plan-fact-calc';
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

const DAY_MS = 86_400_000;
// Only turnover has a fact today; gross profit waits for the analytics service to fix the cost per sold line.
const FACT_METRIC = 'turnover';

// Plan against fact: nothing is stored, a figure the analytics service cannot return is null, never zero.
@Injectable()
export class SalesPlanFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly orders: OrderAnalyticsService,
        private readonly sales: SalesAnalyticsService,
    ) {}

    async fact(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number | null,
    ): Promise<SalesPlanFactDto> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const { version, shown } = view;
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const shownIds = new Set(shown.map(line => line.id as number));
        const reported = shown.filter(line =>
            parentLineId === null
                ? line.parentLineId === null || !shownIds.has(line.parentLineId)
                : line.parentLineId === parentLineId,
        );
        const turnoverLines = shown.filter(line => line.metric === FACT_METRIC);
        const from = new Date(`${plan.periodStart}T00:00:00.000Z`);
        const to = new Date(new Date(`${plan.periodEnd}T00:00:00.000Z`).getTime() + DAY_MS);
        const needsCustomers = turnoverLines.some(line => line.kind === 'customer');
        const needsManagers = turnoverLines.some(line => line.kind !== 'customer');
        const managers = needsManagers
            ? await this.byDimension(ctx, version.basis, 'manager', from, to)
            : null;
        const customers = needsCustomers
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
                const value =
                    line.metric === FACT_METRIC ? (fact.get(line.id as number) ?? null) : null;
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
    ): Promise<Map<string, number> | null> {
        const common = { from, to, granularity: 'NONE' as const };
        if (basis === 'orders') {
            const result = await this.orders.query(ctx, {
                ...common,
                dimension: by === 'manager' ? 'COUNTERPARTY_MANAGER' : 'CUSTOMER',
            });
            if (result.state !== 'OK') return null;
            return minorByDimension(
                result.rows.map(row => ({
                    dimensionId: row.dimensionId,
                    currency: row.currency,
                    amount: row.turnover,
                })),
            );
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
        return minorByDimension(rows);
    }
}
