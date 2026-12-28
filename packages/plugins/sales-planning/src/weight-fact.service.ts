import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    OrderSliceAnalyticsService,
    WeightFactReader,
    type WeightSubject,
} from '@mivend/plugin-analytics';
import { ContractConsumptionUnavailableError } from '@mivend/plugin-counterparty';
import { QueryTooLargeError } from 'shared';

import type { SalesPlan } from './entities/sales-plan.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import { factSegments, planFactFilters } from './kpi-rules';
import { windowReads } from './membership-days';
import { PartnerLinksService } from './partner-links.service';
import { unitErpId, unitPartner } from './partner-unit';
import { factOfLines } from './sales-plan-fact-calc';
import { TerritoryRangeRowsService } from './territory-range-rows.service';

// One analytics call carries at most this many partner sets.
const BATCH = 300;
const TOO_LARGE = 'fact request too large';

const grams = (kg: string): number => Math.round(Number(kg) * 1000);

// The fact of a weight KPI: kilograms of shipped sales net of returns, in grams, read per partner over the days its
// counterparties are members. Manager, head and department lines are the sum of the partners below; sales basis only.
@Injectable()
export class WeightFactService {
    constructor(
        private readonly slices: OrderSliceAnalyticsService,
        private readonly reader: WeightFactReader,
        private readonly ranges: TerritoryRangeRowsService,
        private readonly links: PartnerLinksService,
    ) {}

    async read(
        ctx: RequestContext,
        input: {
            version: SalesPlanVersion;
            plan: SalesPlan;
            code: string;
            lines: readonly SalesPlanLine[];
        },
    ): Promise<Outcomes> {
        const { version, plan, code, lines } = input;
        const kpi = version.snapshot?.kpis[code];
        if (!kpi) return noFact('no fact source');
        if (lines.some(l => l.kind === 'company' || l.kind === 'distribution')) {
            return noFact('unsupported for a company line');
        }
        if (version.basis !== 'sales') return noFact('sales basis only');
        if (plan.territoryId === null) return noFact('unsupported for a plan without territory');
        const partnerIds = [
            ...new Set(lines.filter(l => l.kind === 'partner').map(l => l.subjectId)),
        ];
        const period = { from: plan.periodStart, to: plan.periodEnd };
        try {
            const found = await this.ranges.rangesFor(ctx, plan.territoryId, partnerIds, period);
            if (found?.rows.length) return noFact('product range not counted');
            const member =
                found?.membership ?? (await this.links.membership(ctx, partnerIds, period));
            const units = [...member.keys()];
            const totals = new Map<string, number>(partnerIds.map(id => [id, 0]));
            const leftOut = { lines: 0 };
            for (const segment of factSegments(
                kpi,
                version.snapshot?.sets ?? {},
                period.from,
                period.to,
            )) {
                const verdict = planFactFilters(
                    kpi,
                    version.snapshot?.sets ?? {},
                    'sales',
                    segment,
                    true,
                );
                if (!verdict.ok) return noFact(verdict.reason);
                const { manufacturerIds, groupFilters, organizationIds, productRules } =
                    verdict.plan;
                if (productRules || groupFilters.some(g => g.kind === 'CUSTOMER_GROUP')) {
                    return noFact('unsupported filter');
                }
                const groups = await this.slices.resolveGroups(ctx, groupFilters);
                if (groups.state !== 'OK') return noFact(TOO_LARGE);
                if (groups.empty) return noFact('empty slice set');
                const brands = manufacturerIds.length ? manufacturerIds : [null];
                const categories = groups.productCategoryIds.length
                    ? groups.productCategoryIds
                    : [null];
                for (const window of windowReads(member, units, segment)) {
                    const byPartner = new Map<string, string[]>();
                    for (const unit of window.customers ?? units) {
                        const list = byPartner.get(unitPartner(unit)) ?? [];
                        list.push(unitErpId(unit));
                        byPartner.set(unitPartner(unit), list);
                    }
                    const subjects: WeightSubject[] = [...byPartner].flatMap(([partner, erpIds]) =>
                        brands.flatMap(manufacturerId =>
                            categories.map(productCategoryId => ({
                                key: `${partner}|${manufacturerId}|${productCategoryId}`,
                                counterpartyErpIds: erpIds,
                                organizationIds,
                                from: window.from,
                                to: window.to,
                                manufacturerId,
                                productCategoryId,
                            })),
                        ),
                    );
                    for (let at = 0; at < subjects.length; at += BATCH) {
                        const batch = subjects.slice(at, at + BATCH);
                        const answer = await this.reader.read(ctx, batch);
                        for (const subject of batch) {
                            const figure = answer.get(subject.key)?.[0];
                            const partner = subject.key.split('|')[0];
                            totals.set(
                                partner,
                                (totals.get(partner) ?? 0) + grams(figure?.weightKg ?? '0'),
                            );
                            leftOut.lines += figure?.leftOut?.lines ?? 0;
                        }
                    }
                }
            }
            const fact = factOfLines(
                lines.map(l => ({
                    id: l.id as number,
                    parentLineId: l.parentLineId,
                    kind: l.kind,
                    subjectId: l.subjectId,
                })),
                null,
                { values: totals, complete: true, currency: null },
                true,
            );
            return lineId => ({
                fact: fact.get(lineId) ?? null,
                reason: fact.get(lineId) == null ? 'analytics unavailable' : null,
                outside: null,
                linesWithoutWeight: leftOut.lines,
            });
        } catch (error) {
            if (
                error instanceof QueryTooLargeError ||
                error instanceof ContractConsumptionUnavailableError
            ) {
                return noFact(TOO_LARGE);
            }
            throw error;
        }
    }
}
