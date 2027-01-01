// Amounts are stored units: minor money units, grams, whole partners.
export interface KpiDef {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
}

export interface KpiCase {
    additive: boolean;
    // The company fact is the sum of the territory top facts (count and weight); other kinds read their own organization figure.
    companySum: boolean;
    company: number;
    // What the company plan assigns to the heads of the three territories; the rest stays unassigned.
    heads: [number, number, number];
    // Relative shares of the three partners of the first territory, then the same after the re-distribution.
    weights: [number, number, number];
    reweights: [number, number, number];
}

const additive = (company: number, heads: KpiCase['heads'], companySum: boolean): KpiCase => ({
    additive: true,
    companySum,
    company,
    heads,
    weights: [5, 3, 2],
    reweights: [1, 1, 8],
});

// One row per kind of the KPI registry (unit and fact source); a kind without a row fails the group.
const CASES: Record<string, KpiCase> = {
    'money:turnover': additive(900_000_000, [400_000_000, 300_000_000, 100_000_000], false),
    'money:gross-profit': additive(200_000_000, [90_000_000, 60_000_000, 20_000_000], false),
    'money:none': additive(200_000_000, [90_000_000, 60_000_000, 20_000_000], false),
    'weight_kg:sold-weight': additive(60_000_000, [30_000_000, 20_000_000, 5_000_000], true),
    'count:activeUnits': {
        additive: false,
        companySum: true,
        company: 10,
        heads: [5, 3, 1],
        weights: [5, 3, 2],
        reweights: [1, 1, 8],
    },
};

export const kindOf = (kpi: Pick<KpiDef, 'unit' | 'factSource'>): string =>
    `${kpi.unit}:${kpi.factSource ?? 'none'}`;

// Fails with every uncovered KPI at once, so a new kind is never silently left out.
export function casesOf(registry: readonly KpiDef[]): Map<string, KpiCase> {
    const found = new Map<string, KpiCase>();
    const problems: string[] = [];
    for (const kpi of registry) {
        const row = CASES[kindOf(kpi)];
        if (!row) {
            problems.push(
                `KPI "${kpi.code}" is of kind "${kindOf(kpi)}" with no row in fixtures/planning-hierarchy/kpi-cases.ts: add one so the kind goes through the whole hierarchy (#558)`,
            );
        } else if (row.additive !== kpi.additive) {
            problems.push(
                `KPI "${kpi.code}" is ${kpi.additive ? '' : 'not '}additive but its case row says the opposite`,
            );
        } else found.set(kpi.code, row);
    }
    if (problems.length > 0) throw new Error(problems.join('\n'));
    return found;
}
