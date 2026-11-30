import type { LineDraft } from './line-tree';

export interface PlanComposition {
    departmentErpId: string;
    // Null: the territory has no assignee on the day, so the plan has no manager line and no customer lines.
    assigneeErpId: string | null;
    memberErpIds: readonly string[];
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

// Department line, the assignee's manager line under it, the members as customer lines, per KPI.
export function territoryLines(metrics: readonly string[], c: PlanComposition): LineDraft[] {
    return metrics.flatMap(metric => [
        line(`d:${metric}`, null, 'department', c.departmentErpId, metric),
        ...(c.assigneeErpId === null
            ? []
            : [
                  line(`m:${metric}`, `d:${metric}`, 'manager', c.assigneeErpId, metric),
                  ...c.memberErpIds.map(erpId =>
                      line(`c:${metric}:${erpId}`, `m:${metric}`, 'customer', erpId, metric),
                  ),
              ]),
    ]);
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
        const manager = mine.find(l => l.kind === 'manager' && l.parentKey === department.key);
        const managerLine =
            c.assigneeErpId === null
                ? null
                : {
                      ...(manager ??
                          line(`m:${metric}`, department.key, 'manager', c.assigneeErpId, metric)),
                      subjectId: c.assigneeErpId,
                  };
        const reconciled = new Set<string>(manager ? [manager.key] : []);
        if (managerLine) {
            result.push(managerLine);
            const kept = new Map(
                mine
                    .filter(l => l.kind === 'customer' && l.parentKey === manager?.key)
                    .map(l => [l.subjectId, l]),
            );
            for (const erpId of c.memberErpIds) {
                result.push(
                    kept.get(erpId) ??
                        line(`c:${metric}:${erpId}`, managerLine.key, 'customer', erpId, metric),
                );
            }
            for (const l of kept.values()) reconciled.add(l.key);
        }
        const dropped = new Set(
            mine.filter(l => l.kind === 'customer' && l.parentKey === manager?.key).map(l => l.key),
        );
        if (manager && !managerLine) dropped.add(manager.key);
        // Anything the owner added by hand elsewhere in the tree stays.
        for (const l of mine) {
            if (l === department || reconciled.has(l.key) || dropped.has(l.key)) continue;
            if (l.kind === 'department' && l.parentKey === null) continue;
            if (l.parentKey !== null && dropped.has(l.parentKey)) continue;
            result.push(l);
        }
    }
    return result;
}
