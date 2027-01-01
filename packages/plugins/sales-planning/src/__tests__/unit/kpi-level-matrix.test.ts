import { describe, expect, it, vi } from 'vitest';

import { assertAssignments } from '../../assignment/company-assignment-rules';
import { CompanyFactService } from '../../company-fact.service';
import { assertCountLines, assertCountPlanHasTerritory } from '../../count-kpi';
import { assertDistributionKpis } from '../../distribution-plan-rules';
import { SUPPORTED_FACT_SOURCES, SUPPORTED_UNITS } from '../../kpi-rules';
import { hierarchySummableKpis } from '../../plan-kpi-lines';
import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { FrozenKpi, PlanSnapshot } from '../../types';

// Update the planning-kpi-levels skill table together with this one: a KPI kind x level cell is data.
const base = { definitionVersion: 1, filters: [], name: 'k' };
const KPIS: Record<string, FrozenKpi> = {
    money: { ...base, unit: 'money', additive: true, factSource: 'turnover' },
    'gross-profit': { ...base, unit: 'money', additive: true, factSource: 'gross-profit' },
    weight_kg: { ...base, unit: 'weight_kg', additive: true, factSource: 'sold-weight' },
    count: {
        ...base,
        unit: 'count',
        additive: false,
        factSource: 'activeUnits',
        count: { countingUnit: 'partner', window: 'calendarMonth', thresholdAmount: null },
    },
};
const snapshot = { kpis: KPIS } as unknown as PlanSnapshot;

const SUPPORTED = 'supported';
const NOT_ADDITIVE = 'METRIC_NOT_ADDITIVE';
const NEEDS_TERRITORY = 'COUNT_KPI_NEEDS_TERRITORY';
const DISTRIBUTION = (code: string): string =>
    `The KPI ${code} cannot be used in a distribution plan: pick a count KPI of partners without slice sets`;

type Cell = typeof SUPPORTED | string;
interface Row {
    companyLine: Cell;
    headAssignment: Cell;
    managerSplit: Cell;
    partnerLine: Cell;
    companyFact: Cell;
    departmentPlan: Cell;
    distributionPlan: Cell;
}

const MATRIX: Record<string, Row> = {
    money: {
        companyLine: SUPPORTED,
        headAssignment: SUPPORTED,
        managerSplit: SUPPORTED,
        partnerLine: SUPPORTED,
        companyFact: SUPPORTED,
        departmentPlan: SUPPORTED,
        distributionPlan: DISTRIBUTION('money'),
    },
    'gross-profit': {
        companyLine: SUPPORTED,
        headAssignment: SUPPORTED,
        managerSplit: SUPPORTED,
        partnerLine: SUPPORTED,
        companyFact: SUPPORTED,
        departmentPlan: SUPPORTED,
        distributionPlan: DISTRIBUTION('gross-profit'),
    },
    weight_kg: {
        companyLine: SUPPORTED,
        headAssignment: SUPPORTED,
        managerSplit: SUPPORTED,
        partnerLine: SUPPORTED,
        companyFact: SUPPORTED,
        departmentPlan: SUPPORTED,
        distributionPlan: DISTRIBUTION('weight_kg'),
    },
    count: {
        companyLine: SUPPORTED,
        headAssignment: SUPPORTED,
        managerSplit: SUPPORTED,
        partnerLine: 'COUNT_PARTNER_LINE',
        companyFact: SUPPORTED,
        departmentPlan: NEEDS_TERRITORY,
        distributionPlan: SUPPORTED,
    },
};

const settle = (work: () => void): Cell => {
    try {
        work();
    } catch (error) {
        const e = error as { message: string; extensions?: { code?: string } };
        const code = e.extensions?.code;
        return code && code !== 'USER_INPUT_ERROR' ? code : e.message;
    }
    return SUPPORTED;
};

const factOf = async (code: string): Promise<Cell> => {
    const kpi = KPIS[code];
    const table = { values: new Map([['org-1', 5]]), complete: true, currency: 'RUB' };
    const companies = new CompanyFactService({ fetch: vi.fn(async () => table) } as never);
    const companyWeights = {
        read: vi.fn(async () => () => ({ fact: 1, reason: null, outside: null })),
    };
    const companyGross = {
        read: vi.fn(async () => () => ({ fact: 1, reason: null, outside: null })),
    };
    const companyCounts = {
        read: vi.fn(async () => () => ({ fact: 1, reason: null, outside: null })),
    };
    const none = {} as never;
    const service = new SalesPlanFactService(
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        none,
        companies,
        undefined,
        undefined,
        companyWeights as never,
        companyGross as never,
        companyCounts as never,
    );
    const outcomes = await service.forKpi(
        {} as never,
        {
            basis: 'sales',
            snapshot: { kpis: { [code]: kpi }, sets: {} },
        } as never,
        code,
        [{ id: 1, kind: 'company', subjectId: 'org-1' }] as never,
        { periodStart: '2027-03-01', periodEnd: '2027-03-31' } as never,
        'UTC',
        true,
        { calls: 0 } as never,
    );
    return outcomes(1).reason ?? SUPPORTED;
};

const actual = async (code: string): Promise<Row> => {
    const kpi = KPIS[code];
    const summable = hierarchySummableKpis(snapshot);
    const one = { [code]: kpi };
    return {
        companyLine: settle(() =>
            assertCountLines({ kpis: one } as unknown as PlanSnapshot, [
                { kind: 'company', metric: code, targetAmount: 1, amount: 1, proposalAmount: null },
            ]),
        ),
        headAssignment: settle(() =>
            assertAssignments([{ territoryId: 1, metric: code, amount: 1 }], summable),
        ),
        managerSplit: summable.has(code) ? SUPPORTED : NOT_ADDITIVE,
        partnerLine: settle(() =>
            assertCountLines({ kpis: one } as unknown as PlanSnapshot, [
                {
                    kind: 'partner',
                    metric: code,
                    targetAmount: 1,
                    amount: 1,
                    proposalAmount: null,
                },
            ]),
        ),
        companyFact: await factOf(code),
        departmentPlan: settle(() => assertCountPlanHasTerritory(one, null)),
        distributionPlan: settle(() => assertDistributionKpis(one)),
    };
};

describe('KPI kind x level matrix', () => {
    it.each(Object.keys(MATRIX))(
        '%s: every cell is supported or has its documented reason',
        async code => {
            expect(await actual(code)).toEqual(MATRIX[code]);
        },
    );

    it('has a row for every unit and every fact source of the code base', () => {
        const rowUnits = new Set(Object.values(KPIS).map(kpi => kpi.unit));
        const rowSources = new Set(Object.values(KPIS).map(kpi => kpi.factSource));
        expect([...SUPPORTED_UNITS].filter(unit => !rowUnits.has(unit))).toEqual([]);
        expect([...SUPPORTED_FACT_SOURCES].filter(source => !rowSources.has(source))).toEqual([]);
        expect(Object.keys(KPIS).sort()).toEqual(Object.keys(MATRIX).sort());
    });
});
