import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { newSliceCallBudget } from '@mivend/plugin-analytics';
import { TerritoryRangeChangeService, type MovedPair } from '@mivend/plugin-territories';
import { QueryTooLargeError } from 'shared';

import { KpiFactSourceService, type SplitRead } from './kpi-fact-source.service';
import { planFactFilters } from './kpi-rules';
import { SUGGESTION_MONTHS, lastMonthsWindow, openRows, suggestedAmount } from './range-suggestion';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { sumTables, type FactTable } from './sales-plan-fact-calc';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { businessTimeZone, periodBounds } from './sales-plan-period';
import { todayIso } from '@mivend/plugin-territories';
import { windowsByCustomer, type SplitMode } from './territory-range-split';
import { withMembership } from './membership-days';
import { PartnerLinksService } from './partner-links.service';
import { partnerTable, unitErpId, unitMembership, type LinkWindow } from './partner-unit';

export interface RangeSuggestion {
    lineId: string;
    subjectId: string;
    subjectName: string | null;
    metric: string;
    previousAmount: number;
    suggestedAmount: number;
}

// Suggests, never saves: a line's amount less the share of the moved range in its partner's last months of fact.
@Injectable()
export class SalesPlanRangeSuggestionService {
    constructor(
        private readonly lines: SalesPlanLinesService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly changes: TerritoryRangeChangeService,
        private readonly source: KpiFactSourceService,
        private readonly names: SalesPlanNamesService,
        private readonly links: PartnerLinksService,
    ) {}

    // Any trouble with the fact gives no suggestion for the affected lines, never an error.
    async suggest(
        ctx: RequestContext,
        versionId: number,
        mayReadFact: boolean,
    ): Promise<RangeSuggestion[]> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (
            !view ||
            !mayReadFact ||
            view.version.status !== 'draft' ||
            view.plan.territoryId === null
        )
            return [];
        const pending = await this.acks.pending(ctx, view.plan);
        if (pending.length === 0) return [];
        let pairs: MovedPair[];
        try {
            pairs = await this.changes.movedPairs(
                ctx,
                view.plan.territoryId,
                view.plan.periodEnd,
                pending.map(change => change.uuid),
            );
        } catch (error) {
            if (error instanceof QueryTooLargeError) return [];
            throw error;
        }
        const window = lastMonthsWindow(todayIso(), SUGGESTION_MONTHS);
        const partnerLines = view.shown.filter(line => line.kind === 'partner');
        const links = await this.links.links(
            ctx,
            [...new Set(partnerLines.map(l => l.subjectId))],
            window,
        );
        const movedErp = new Set(pairs.map(pair => pair.customerErpId));
        const movedPartners = new Set(
            links.filter(l => movedErp.has(l.erpId)).map(l => l.partnerUuid),
        );
        const customers = partnerLines.filter(line => movedPartners.has(line.subjectId));
        const read: SplitRead = { budget: newSliceCallBudget(), scope: null };
        const out: RangeSuggestion[] = [];
        for (const code of new Set(customers.map(line => line.metric))) {
            out.push(
                ...(await this.forMetric(ctx, view.version, code, customers, pairs, links, read)),
            );
        }
        return read.budget.exceeded ? [] : out;
    }

    private async forMetric(
        ctx: RequestContext,
        version: SalesPlanVersion,
        code: string,
        customerLines: readonly SalesPlanLine[],
        pairs: readonly MovedPair[],
        links: readonly LinkWindow[],
        read: SplitRead,
    ): Promise<RangeSuggestion[]> {
        const kpi = version.snapshot?.kpis[code];
        const lines = customerLines.filter(line => line.metric === code);
        if (!kpi || kpi.unit !== 'money' || kpi.filters.length > 0 || version.basis !== 'orders')
            return [];
        const window = lastMonthsWindow(todayIso(), SUGGESTION_MONTHS);
        const verdict = planFactFilters(kpi, {}, 'orders', { ...window, members: {} });
        if (!verdict.ok || verdict.plan.groupFilters.length > 0) return [];
        const mine = new Set(lines.map(line => line.subjectId));
        const membership = unitMembership(
            links.filter(l => mine.has(l.partnerUuid)),
            null,
        );
        const ids = [...membership.keys()];
        const unitsByCounterparty = new Map<string, string[]>();
        for (const unit of ids) {
            const erpId = unitErpId(unit);
            unitsByCounterparty.set(erpId, [...(unitsByCounterparty.get(erpId) ?? []), unit]);
        }
        const timeZone = businessTimeZone();
        const windows = windowsByCustomer(openRows(pairs, unitsByCounterparty), window, timeZone);
        const bounds = periodBounds(window.from, window.to, timeZone);
        const read2 = async (mode: SplitMode): Promise<FactTable | null> => {
            const table = await this.source.fetchSplit(
                ctx,
                {
                    basis: 'orders',
                    mode,
                    period: bounds,
                    filters: verdict.plan,
                    customers: ids,
                    windows,
                    selection: null,
                    clip: slices => withMembership(slices, membership, window, timeZone),
                },
                read,
            );
            return table && table.complete ? partnerTable(sumTables([table])) : null;
        };
        const names = await this.names.subjects(ctx, lines);
        const movedFact = await read2('product');
        const restFact = movedFact ? await read2('primary') : null;
        if (!movedFact || !restFact) return [];
        return lines.flatMap(line => {
            const amount = suggestedAmount(
                line.amount,
                movedFact.values.get(line.subjectId) ?? 0,
                restFact.values.get(line.subjectId) ?? 0,
            );
            return amount === null
                ? []
                : [
                      {
                          lineId: String(line.id),
                          subjectId: line.subjectId,
                          subjectName: names.get(subjectKey(line.kind, line.subjectId)) ?? null,
                          metric: code,
                          previousAmount: line.amount,
                          suggestedAmount: amount,
                      },
                  ];
        });
    }
}
