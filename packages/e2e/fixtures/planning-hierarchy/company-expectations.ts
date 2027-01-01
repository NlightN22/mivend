import type { PlanRef } from './api';
import type { KpiCase, KpiDef } from './kpi-cases';
import type { Hierarchy } from './seed';
import { companyFactViolations, factViolations } from './tree';
import { readTree, shapeOf } from './territory-read';

// The company line of a KPI: still the one figure that was planned, and a fact that follows the rule of its kind.
export async function companyProblems(
    kpi: KpiDef,
    row: KpiCase,
    seed: Hierarchy,
    company: PlanRef,
    versions: ReadonlyMap<number, string>,
): Promise<string[]> {
    const found: string[] = [];
    const roots = await readTree('director', company.versionId, kpi.code);
    const line = roots[0];
    if (roots.length !== 1 || line.kind !== 'company')
        return [`${kpi.code}: the company plan has ${roots.length} lines, want one company line`];
    if (line.amount !== row.company)
        found.push(`company line holds ${line.amount}, want ${row.company}`);
    found.push(...factViolations(line, row.additive));
    if (row.companySum) {
        const tops: Array<number | null> = [];
        for (let i = 0; i < seed.territories.length; i++) {
            const shape = shapeOf(await readTree('director', versions.get(i) as string, kpi.code));
            if ('problem' in shape) return [...found, `${kpi.code}: ${shape.problem}`];
            tops.push(shape.department.fact);
        }
        found.push(
            ...companyFactViolations(
                { lineId: line.id, fact: line.fact, unavailableReason: line.reason },
                tops,
            ),
        );
    }
    return found.map(p => (p.startsWith(kpi.code) ? p : `${kpi.code}: ${p}`));
}
