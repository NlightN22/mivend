import type { KpiCase, KpiDef } from './kpi-cases';
import type { Territory } from './seed';
import { factViolations, sumViolations, type Node } from './tree';
import { shapeOf } from './territory-read';

export interface Expectation {
    assigned: number;
    // null: the manager line is not planned in this scenario; a number is the amount of the manager line.
    manager: number | null;
    // Partner lines expected below the manager: how many (0 = none, the distribution is skipped or not offered).
    partners: number;
}

// What a territory plan must hold for a KPI, from the case and the territory's place in the layout.
export function expectationOf(
    kpi: KpiDef,
    row: KpiCase,
    index: 0 | 1 | 2,
    territory: Territory,
): Expectation {
    const assigned = row.heads[index];
    if (!territory.withManager) return { assigned, manager: null, partners: 0 };
    const distributed = row.additive && index === 0;
    return {
        assigned,
        manager: assigned,
        partners: distributed ? territory.partnerErpIds.length : 0,
    };
}

const same = (name: string, got: number, want: number, into: string[]): void => {
    if (got !== want) into.push(`${name} is ${got}, want ${want}`);
};

// Every level of one KPI in one territory plan: amounts by level, children against parent, facts by their rule.
export function territoryProblems(
    kpi: KpiDef,
    row: KpiCase,
    want: Expectation,
    roots: readonly Node[],
    territory: Territory,
): string[] {
    const found: string[] = [];
    const shape = shapeOf(roots);
    if ('problem' in shape) return [`${territory.name}: ${shape.problem}`];
    const at = (level: string): string => `${territory.name} ${level}`;
    same(at('department'), shape.department.amount, want.assigned, found);
    same(at('head'), shape.head.amount, want.assigned, found);
    if (want.manager === null) {
        if (shape.manager) found.push(at('has a manager line, want none'));
    } else if (!shape.manager) {
        found.push(at('has no manager line'));
    } else {
        same(at('manager'), shape.manager.amount, want.manager, found);
    }
    same(at('partner lines'), shape.partners.length, want.partners, found);
    if (row.additive) found.push(...sumViolations(shape.department).map(p => `${at('sum')}: ${p}`));
    found.push(...factViolations(shape.department, row.additive).map(p => `${at('fact')}: ${p}`));
    if (!row.additive && shape.department.fact !== null) {
        const members = territory.partnerErpIds.length;
        if (shape.department.fact !== members)
            found.push(at(`count fact ${shape.department.fact}, want ${members} members`));
    }
    return found.map(p => `${kpi.code}: ${p}`);
}
