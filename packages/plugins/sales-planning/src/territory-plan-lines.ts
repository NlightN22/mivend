import type { LineDraft } from './line-tree';

export interface PlanComposition {
    departmentErpId: string;
    // Null: the head has no ERP user, so the plan has no head, manager or customer lines.
    headErpId: string | null;
    // Null: nobody is assigned on the day, so the plan has no manager and no customer lines.
    assigneeErpId: string | null;
    memberErpIds: readonly string[];
    // KPIs counted in units: no customer lines.
    countMetrics?: ReadonlySet<string>;
}

const line = (
    key: string,
    parentKey: string | null,
    kind: LineDraft['kind'],
    subjectId: string,
    metric: string,
): LineDraft => ({
    key,
    parentKey,
    kind,
    subjectId,
    metric,
    targetAmount: 0,
    proposalAmount: null,
    amount: 0,
});

const lineMembers = (c: PlanComposition, metric: string): readonly string[] =>
    c.countMetrics?.has(metric) ? [] : c.memberErpIds;

// Department, the territory head, the assignee's manager line and the members as customer lines, per KPI.
export function territoryLines(metrics: readonly string[], c: PlanComposition): LineDraft[] {
    return metrics.flatMap(metric => [
        line(`d:${metric}`, null, 'department', c.departmentErpId, metric),
        ...(c.headErpId === null
            ? []
            : [
                  line(`h:${metric}`, `d:${metric}`, 'head', c.headErpId, metric),
                  ...(c.assigneeErpId === null
                      ? []
                      : [
                            line(`m:${metric}`, `h:${metric}`, 'manager', c.assigneeErpId, metric),
                            ...lineMembers(c, metric).map(erpId =>
                                line(
                                    `c:${metric}:${erpId}`,
                                    `m:${metric}`,
                                    'customer',
                                    erpId,
                                    metric,
                                ),
                            ),
                        ]),
              ]),
    ]);
}

// Customers on lines the retake keeps outside the assignee's manager line.
function survivingCustomers(
    lines: readonly LineDraft[],
    departmentKey: string,
    gone: ReadonlySet<string>,
): Set<string> {
    const byKey = new Map(lines.map(l => [l.key, l]));
    const survives = (l: LineDraft): boolean => {
        if (gone.has(l.key)) return false;
        if (l.parentKey === null || l.parentKey === departmentKey) return true;
        const parent = byKey.get(l.parentKey);
        return !gone.has(l.parentKey) && parent !== undefined && survives(parent);
    };
    return new Set(lines.filter(l => l.kind === 'customer' && survives(l)).map(l => l.subjectId));
}

// A revision re-takes the composition: amounts of kept lines stay, new members start at zero, the rest leaves.
export function reconcileTerritoryLines(
    existing: readonly LineDraft[],
    metrics: readonly string[],
    c: PlanComposition,
): LineDraft[] {
    const result: LineDraft[] = [];
    for (const metric of metrics) {
        const mine = existing.filter(l => l.metric === metric);
        const department =
            mine.find(l => l.kind === 'department' && l.parentKey === null) ??
            line(`d:${metric}`, null, 'department', c.departmentErpId, metric);
        result.push(department);
        const head = mine.find(l => l.kind === 'head' && l.parentKey === department.key);
        const manager = mine.find(l => l.kind === 'manager' && l.parentKey === head?.key);
        const members = mine.filter(l => l.kind === 'customer' && l.parentKey === manager?.key);
        const gone = new Set<string>([head, manager, ...members].flatMap(l => (l ? [l.key] : [])));
        if (c.headErpId !== null) {
            const headLine = {
                ...(head ?? line(`h:${metric}`, department.key, 'head', c.headErpId, metric)),
                subjectId: c.headErpId,
            };
            result.push(headLine);
            if (c.assigneeErpId !== null) {
                const managerLine = {
                    ...(manager ??
                        line(`m:${metric}`, headLine.key, 'manager', c.assigneeErpId, metric)),
                    parentKey: headLine.key,
                    subjectId: c.assigneeErpId,
                };
                result.push(managerLine);
                const kept = new Map(members.map(l => [l.subjectId, l]));
                const elsewhere = survivingCustomers(mine, department.key, gone);
                for (const erpId of lineMembers(c, metric)) {
                    if (!kept.has(erpId) && elsewhere.has(erpId)) continue;
                    result.push(
                        kept.get(erpId) ??
                            line(
                                `c:${metric}:${erpId}`,
                                managerLine.key,
                                'customer',
                                erpId,
                                metric,
                            ),
                    );
                }
            }
        }
        // Lines the owner added elsewhere stay unless they hang below a line that left.
        for (const l of mine) {
            if (l === department || gone.has(l.key)) continue;
            if (l.parentKey !== null && gone.has(l.parentKey)) continue;
            if (l.kind === 'department' && l.parentKey === null) continue;
            result.push(l);
        }
    }
    return result;
}
