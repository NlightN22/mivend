import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { COUNT_UNIT } from './count-kpi';
import { WEIGHT_UNIT } from './weight-kpi';
import { WeightFactService } from './weight-fact.service';
import {
    CompanyGrossProfitFactService,
    type TerritoryOutcomes,
} from './company-gross-profit-fact.service';
import { CompanyCountFactService } from './company-count-fact.service';
import { CompanyWeightFactService } from './company-weight-fact.service';
import { CompanyFactService } from './company-fact.service';
import { GrossProfitFactService } from './gross-profit-fact.service';
import { CountFactService } from './count-fact.service';
import { DistributionFactService } from './distribution-fact.service';
import { KpiFactSourceService } from './kpi-fact-source.service';
import { factTables, type FactRead, type SegmentRead } from './kpi-fact-tables';
import {
    MAX_CALLS_PER_READ,
    MAX_SALES_CALLS_PER_READ,
    newSliceCallBudget,
} from '@mivend/plugin-analytics';
import { factOutcomes, noFact, type FactOutcome, type Outcomes } from './kpi-fact-outcome';
import { salesWindows, segmentSelection } from './kpi-product-selection';
import {
    MAX_FACT_CALLS,
    factSegments,
    planFactFilters,
    productRulesOf,
    salesSliceNeedsLines,
} from './kpi-rules';
import { windowReads } from './membership-days';
import { levelOf } from './line-scope';
import { PartnerLinksService } from './partner-links.service';
import { partnerTable } from './partner-unit';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { businessTimeZone } from './sales-plan-period';
import { TerritoryRangeConditionsService } from './territory-range-conditions.service';
import { TerritoryRangeRowsService } from './territory-range-rows.service';
import type { SalesPlanFactDto, SalesPlanFactRowDto } from './sales-plan-fact-dto';

export type { SalesPlanFactDto, SalesPlanFactRowDto };

// Plan against fact: nothing is stored, a figure the analytics service cannot return is null with a reason, never zero.
@Injectable()
export class SalesPlanFactService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly source: KpiFactSourceService,
        private readonly ranges: TerritoryRangeRowsService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly rangeConditions: TerritoryRangeConditionsService,
        private readonly links: PartnerLinksService,
        private readonly grossProfit: GrossProfitFactService,
        private readonly counts: CountFactService,
        private readonly companies: CompanyFactService,
        private readonly distribution?: DistributionFactService,
        private readonly weights?: WeightFactService,
        private readonly companyWeights?: CompanyWeightFactService,
        private readonly companyGross?: CompanyGrossProfitFactService,
        private readonly companyCounts?: CompanyCountFactService,
    ) {}

    async fact(
        ctx: RequestContext,
        versionId: number,
        parentLineId: number | null,
        mayReadFact: boolean,
        lineIds?: readonly number[],
    ): Promise<SalesPlanFactDto> {
        const view = await this.lines.visibleLines(ctx, versionId);
        if (!view) throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        const { version, shown } = view;
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const timeZone = businessTimeZone();
        const kpiCodes = [...new Set(shown.map(line => line.metric))];
        const calls = kpiCodes.reduce((total, code) => {
            const kpi = version.snapshot?.kpis[code];
            const levels = new Set(
                shown.filter(l => l.metric === code).map(l => (l.kind === 'partner' ? 1 : 0)),
            ).size;
            const segments = kpi
                ? factSegments(kpi, version.snapshot?.sets ?? {}, plan.periodStart, plan.periodEnd)
                : [];
            return total + (kpi?.unit === COUNT_UNIT ? 0 : segments.length * levels);
        }, 0);
        const read: FactRead = {
            calls,
            salesWindowCalls: 0,
            budget: newSliceCallBudget(
                version.basis === 'sales' ? MAX_SALES_CALLS_PER_READ : undefined,
            ),
            scope: null,
        };
        const outcomes = new Map<number, FactOutcome>();
        for (const code of kpiCodes) {
            const kpiLines = shown.filter(line => line.metric === code);
            const outcome =
                calls > MAX_FACT_CALLS
                    ? noFact('fact request too large')
                    : await this.forKpi(
                          ctx,
                          version,
                          code,
                          kpiLines,
                          plan,
                          timeZone,
                          mayReadFact,
                          read,
                      );
            for (const line of kpiLines)
                outcomes.set(line.id as number, outcome(line.id as number));
        }
        const computedAt = new Date();
        // Only the top level carries the mark, so expanding a line costs no extra read.
        const rangeChangedOn =
            parentLineId === null && !lineIds
                ? ((await this.acks.pending(ctx, plan)).map(c => c.effectiveFrom).sort()[0] ?? null)
                : null;
        return {
            versionId: String(versionId),
            basis: version.basis,
            rows: (lineIds
                ? shown.filter(line => lineIds.includes(line.id as number))
                : levelOf(shown, parentLineId)
            ).map(line => {
                const { fact, reason, outside, linesWithoutVat, coverage, count } = outcomes.get(
                    line.id as number,
                ) ?? { fact: null, reason: null, outside: null };
                const latest = count?.months.find(m => m.month === count.month);
                return {
                    lineId: String(line.id),
                    metric: line.metric,
                    plan: line.amount,
                    fact,
                    gap: fact === null ? null : fact - line.amount,
                    outsideFact: fact === null ? null : outside,
                    unavailableReason: fact === null ? reason : null,
                    linesWithoutVat: linesWithoutVat ?? false,
                    coverage: coverage ?? null,
                    factMonth: count?.month ?? null,
                    factBase: latest?.base ?? null,
                    months: count?.months ?? null,
                    rangeChangedOn,
                    computedAt,
                };
            }),
        };
    }

    // The figures of one KPI's lines: every month is asked with its own frozen members, then added up; one month
    // that cannot be answered gives no figure at all, never a partial sum.
    async forKpi(
        ctx: RequestContext,
        version: SalesPlanVersion,
        code: string,
        kpiLines: readonly SalesPlanLine[],
        plan: SalesPlan,
        timeZone: string,
        mayReadFact: boolean,
        read: FactRead,
    ): Promise<Outcomes> {
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return noFact('no fact source');
        if (!mayReadFact) return noFact('no analytics right');
        if (kpi.unit === WEIGHT_UNIT) {
            const input = { version, plan, code, lines: kpiLines };
            const company = kpiLines.some(line => line.kind === 'company');
            const weight = company ? this.companyWeights : this.weights;
            return weight?.read(ctx, input, read) ?? noFact('no fact source');
        }
        const gross = kpi.factSource === 'gross-profit';
        if (kpi.unit === COUNT_UNIT && kpiLines.some(line => line.kind === 'company')) {
            const counted = this.companyCounts?.read(ctx, { version, plan, code }, read);
            return counted ?? noFact('no fact source');
        }
        if (kpiLines.some(line => line.kind === 'company')) {
            if (!gross) return this.companies.read(ctx, { version, plan, code, lines: kpiLines });
            const reader: TerritoryOutcomes = (v, l, p) =>
                this.forKpi(ctx, v, code, l, p, timeZone, mayReadFact, read);
            const company = this.companyGross?.read(ctx, { version, plan, code }, reader);
            return company ?? noFact('no fact source');
        }
        if (this.distribution && kpiLines.some(line => line.kind === 'distribution')) {
            return this.distribution.read(ctx, { version, plan, code, lines: kpiLines, read });
        }
        if (kpi.unit === COUNT_UNIT) {
            return this.counts.read(ctx, { version, plan, code, lines: kpiLines, read });
        }
        if (gross && version.basis !== 'sales') return noFact('sales basis only');
        const sets = version.snapshot?.sets ?? {};
        const territory = (plan.territoryId ?? null) !== null;
        const partnerIds = [
            ...new Set(kpiLines.filter(l => l.kind === 'partner').map(l => l.subjectId)),
        ];
        const period = { from: plan.periodStart, to: plan.periodEnd };
        const ranges = territory
            ? await this.ranges.rangesFor(ctx, plan.territoryId as number, partnerIds, period)
            : null;
        // The counted units: the counterparties of the partner lines, each on the days it is linked to its partner.
        const member = ranges?.membership ?? (await this.links.membership(ctx, partnerIds, period));
        const customerIds = [...member.keys()];
        const rules = productRulesOf(kpi, sets);
        // Product ranges and rules are read over lines; a product plan always is, an empty range counting nothing.
        const sales = version.basis === 'sales';
        const overLines =
            gross ||
            rules !== null ||
            ranges?.mode === 'product' ||
            !!ranges?.rows.length ||
            (sales && salesSliceNeedsLines(kpi, sets));
        const segments = factSegments(kpi, sets, plan.periodStart, plan.periodEnd).flatMap(
            segment => (overLines && sales ? salesWindows(segment) : [segment]),
        );
        const plans: SegmentRead[] = [];
        for (const segment of segments) {
            const verdict = planFactFilters(kpi, sets, version.basis, segment, overLines);
            if (!verdict.ok) return noFact(verdict.reason);
            const compiled = rules
                ? await segmentSelection(this.connection, ctx, rules, segment, timeZone)
                : null;
            if (compiled && !compiled.ok) return noFact(compiled.reason);
            const conditionWindows = ranges?.rows.length
                ? await this.rangeConditions.windows(ctx, {
                      versionId: version.id as number,
                      rows: ranges.rows,
                      segment,
                      timeZone,
                  })
                : null;
            plans.push({
                segment,
                filters: verdict.plan,
                selection: compiled?.selection ?? null,
                conditionWindows,
            });
        }
        if (gross) {
            // Product ranges of a territory are read by slices, which the gross profit call does not have.
            if (ranges?.rows.length) return noFact('unsupported filter');
            return this.grossProfit.outcomes(ctx, {
                lines: kpiLines,
                plans,
                customerIds,
                member,
                territory,
                timeZone,
                budget: read.budget,
            });
        }
        // A primary plan counts a unit only on the days its partner was a member of the territory.
        const reads = plans.flatMap(({ segment, filters }) =>
            windowReads(member, customerIds, segment).map(window => ({ window, filters })),
        );
        const extra = overLines ? 0 : Math.max(0, reads.length - plans.length);
        read.calls += extra;
        if (version.basis === 'sales') read.salesWindowCalls += extra;
        if (read.calls > MAX_FACT_CALLS || read.salesWindowCalls > MAX_CALLS_PER_READ) {
            return noFact('fact request too large');
        }
        // Product rules outside a territory plan: a manager line counts all the manager's customers, planned or not.
        const managerIds = [
            ...new Set(kpiLines.filter(l => l.kind === 'manager').map(l => l.subjectId)),
        ];
        const managers = overLines && !territory && managerIds.length > 0 ? managerIds : null;
        const tables = await factTables(this.source, ctx, {
            basis: version.basis,
            timeZone,
            plans,
            reads,
            customers: customerIds,
            rows: ranges?.rows ?? [],
            mode: ranges?.mode ?? 'primary',
            member,
            overLines,
            wantManagers: kpiLines.some(line => line.kind !== 'partner'),
            wantCustomers: kpiLines.some(line => line.kind === 'partner') || territory,
            managers,
            read,
        });
        // Months answered in different currencies are never added up.
        if (tables.currencies.size > 1) return noFact('mixed currencies');
        if (overLines && read.budget.exceeded) return noFact('fact request too large');
        return factOutcomes({
            lines: kpiLines,
            managers: tables.managers,
            customers: partnerTable(tables.customers),
            territory,
            linesWithoutVat: sales && (overLines || plans.some(plan => plan.filters.lineMode)),
        });
    }
}
