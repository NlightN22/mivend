import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { GrossProfitAnalyticsService, OrderSliceAnalyticsService } from '@mivend/plugin-analytics';
import type { SliceCallBudget } from '@mivend/plugin-analytics';

import { grossProfitFilters } from './gross-profit-filters';
import { addRows, newFigures } from './gross-profit-tables';
import { factOutcomes, noFact, type LineCoverage, type Outcomes } from './kpi-fact-outcome';
import type { SegmentRead } from './kpi-fact-tables';
import { windowReads, type Membership } from './membership-days';
import { unitErpId, unitPartner } from './partner-unit';
import type { FactTable } from './sales-plan-fact-calc';
import { periodBounds } from './sales-plan-period';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';

export interface GrossProfitRead {
    lines: readonly SalesPlanLine[];
    plans: readonly SegmentRead[];
    // The counted units (partner-unit.ts).
    customerIds: readonly string[];
    member: Membership;
    territory: boolean;
    timeZone: string;
    budget: SliceCallBudget;
}

const later = (a: Date, b: Date): Date => (a > b ? a : b);
const earlier = (a: Date, b: Date): Date => (a < b ? a : b);

// Gross profit per partner (its counterparties by the dated link) over sale lines with a cost; manager lines of a territory plan add their customers, other manager lines have no figure.
@Injectable()
export class GrossProfitFactService {
    constructor(
        private readonly profit: GrossProfitAnalyticsService,
        private readonly slices: OrderSliceAnalyticsService,
    ) {}

    async outcomes(ctx: RequestContext, read: GrossProfitRead): Promise<Outcomes> {
        const figures = newFigures();
        let complete = true;
        for (const { segment, filters, selection } of read.plans) {
            const groups = await this.slices.resolveGroups(ctx, filters.groupFilters);
            if (groups.state !== 'OK') {
                read.budget.exceeded = true;
                return noFact('fact request too large');
            }
            if (groups.empty) return noFact('empty slice set');
            for (const window of windowReads(read.member, read.customerIds, segment)) {
                const units = window.customers ? [...window.customers] : [...read.customerIds];
                const owners = new Map<string, string[]>();
                for (const unit of units) {
                    const erpId = unitErpId(unit);
                    owners.set(erpId, [...(owners.get(erpId) ?? []), unitPartner(unit)]);
                }
                const bounds = periodBounds(window.from, window.to, read.timeZone);
                for (const part of selection ?? [null]) {
                    const mapped = grossProfitFilters(
                        filters,
                        groups.customerGroupIds,
                        groups.productCategoryIds,
                        part,
                    );
                    if (!mapped.ok) return noFact('unsupported filter');
                    const from = part ? later(bounds.from, part.validFrom) : bounds.from;
                    const to = part ? earlier(bounds.to, part.validTo) : bounds.to;
                    if (from >= to) continue;
                    const result = await this.profit.query(ctx, {
                        ...mapped.filters,
                        counterpartyIds: [...owners.keys()],
                        from,
                        to,
                        timeZone: read.timeZone,
                        budget: read.budget,
                    });
                    if (result.state === 'TOO_LARGE') return noFact('fact request too large');
                    if (result.state !== 'OK') return noFact('analytics unavailable');
                    complete &&= !result.limitedToVisibleCustomers;
                    if (!addRows(figures, result.rows, owners)) return noFact('other currency');
                }
            }
        }
        const outcomesOf = (values: Map<string, number>): Outcomes => {
            const table: FactTable = { values, complete, currency: null };
            return factOutcomes({
                lines: read.lines,
                managers: null,
                customers: table,
                territory: read.territory,
                linesWithoutVat: true,
            });
        };
        const profit = outcomesOf(figures.profit);
        const total = outcomesOf(figures.total);
        const withCost = outcomesOf(figures.withCost);
        const estimated = outcomesOf(figures.estimated);
        const kinds = new Map(read.lines.map(line => [line.id as number, line.kind]));
        return lineId => {
            const base = profit(lineId);
            const coverage: LineCoverage | null =
                total(lineId).fact === null
                    ? null
                    : {
                          linesTotal: total(lineId).fact ?? 0,
                          linesWithCost: withCost(lineId).fact ?? 0,
                          linesEstimated: estimated(lineId).fact ?? 0,
                      };
            if (base.fact === null) {
                const above = !read.territory && kinds.get(lineId) !== 'partner';
                return { ...base, reason: above ? 'manager level unavailable' : base.reason };
            }
            if (coverage && coverage.linesTotal > 0 && coverage.linesWithCost === 0) {
                return { ...base, fact: null, reason: 'no cost', coverage };
            }
            return { ...base, coverage: coverage && coverage.linesTotal > 0 ? coverage : null };
        };
    }
}
