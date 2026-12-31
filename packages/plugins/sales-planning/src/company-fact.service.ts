import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import { ALL_COMPANIES } from './company-plan-rules';
import { COUNT_UNIT } from './count-kpi';
import { WEIGHT_UNIT } from './weight-kpi';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { SalesPlan } from './entities/sales-plan.entity';
import { KpiFactSourceService } from './kpi-fact-source.service';
import { noFact, type Outcomes } from './kpi-fact-outcome';
import { factSegments, planFactFilters } from './kpi-rules';
import { sumTables, type FactTable } from './sales-plan-fact-calc';
import { businessTimeZone, periodBounds } from './sales-plan-period';

// The fact of a company line is the organization's own figure from the analytics service, by the plan basis; a figure it cannot give is null with a reason.
@Injectable()
export class CompanyFactService {
    constructor(private readonly source: KpiFactSourceService) {}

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
        if (
            kpi.unit === COUNT_UNIT ||
            kpi.unit === WEIGHT_UNIT ||
            kpi.factSource === 'gross-profit'
        ) {
            return noFact('unsupported for a company line');
        }
        const sets = version.snapshot?.sets ?? {};
        const timeZone = businessTimeZone();
        const tables: Array<FactTable | null> = [];
        let lineSums = false;
        for (const segment of factSegments(kpi, sets, plan.periodStart, plan.periodEnd)) {
            const verdict = planFactFilters(kpi, sets, version.basis, segment);
            if (!verdict.ok) return noFact(verdict.reason);
            if (verdict.plan.productRules) return noFact('unsupported filter');
            lineSums ||= version.basis === 'sales' && verdict.plan.lineMode;
            tables.push(
                await this.source.fetch(
                    ctx,
                    version.basis,
                    'organization',
                    periodBounds(segment.from, segment.to, timeZone),
                    verdict.plan,
                ),
            );
        }
        if (tables.some(table => table === null)) return noFact('analytics unavailable');
        const total = sumTables(tables as FactTable[]);
        const currencies = new Set(
            tables.flatMap(table => (table?.currency ? [table.currency] : [])),
        );
        if (currencies.size > 1) return noFact('mixed currencies');
        if (!total.complete) return noFact('analytics unavailable');
        const companyOf = new Map(lines.map(line => [line.id as number, line.subjectId]));
        const all = [...total.values.values()].reduce((sum, value) => sum + value, 0);
        return lineId => ({
            fact:
                companyOf.get(lineId) === ALL_COMPANIES
                    ? all
                    : (total.values.get(companyOf.get(lineId) ?? '') ?? 0),
            reason: null,
            outside: null,
            linesWithoutVat: lineSums,
        });
    }
}
