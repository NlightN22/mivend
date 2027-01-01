import { createTerritoryPlan, readLines, versionStatus, type PlanRef } from './api';
import { allocateByWeights, cancelDraft, removeLines, setManagerAmounts } from './edits';
import type { KpiCase } from './kpi-cases';
import type { Hierarchy } from './seed';
import type { RawLine } from './tree';

// One plan per territory with every KPI of the registry frozen in it.
export async function createTerritoryPlans(seed: Hierarchy): Promise<PlanRef[]> {
    const codes = seed.kpis.map(k => k.code);
    const plans: PlanRef[] = [];
    for (const territory of seed.territories)
        plans.push(await createTerritoryPlan(territory.id, seed.month, codes));
    return plans;
}

// The head of the second territory skips the distribution: its manager line stays a leaf; the third has no manager at all.
export async function planTerritory(
    seed: Hierarchy,
    cases: ReadonlyMap<string, KpiCase>,
    index: 0 | 1 | 2,
    plan: PlanRef,
): Promise<void> {
    const territory = seed.territories[index];
    if (!territory.withManager) return;
    const managers: { lineId: string; amount: number }[] = [];
    const lines = new Map<string, RawLine[]>();
    for (const kpi of seed.kpis) {
        const all = await readLines('director', plan.versionId, kpi.code);
        lines.set(kpi.code, all);
        const manager = all.find(l => l.kind === 'manager');
        if (!manager) throw new Error(`${territory.name} ${kpi.code}: no manager line to plan`);
        managers.push({
            lineId: manager.id,
            amount: (cases.get(kpi.code) as KpiCase).heads[index],
        });
    }
    await setManagerAmounts(plan.versionId, managers);
    for (const kpi of seed.kpis) {
        const row = cases.get(kpi.code) as KpiCase;
        const all = lines.get(kpi.code) ?? [];
        const manager = all.find(l => l.kind === 'manager');
        const partners = all.filter(l => l.kind === 'partner');
        if (!manager || !row.additive) continue;
        if (index === 0) await allocateByWeights(plan.versionId, manager, partners, row.weights);
        else
            await removeLines(
                plan.versionId,
                manager.id,
                partners.map(p => p.id),
            );
    }
}

// A revision of the first territory plan: the partners are split again, and a count manager gets one less.
export async function redistribute(
    seed: Hierarchy,
    cases: ReadonlyMap<string, KpiCase>,
    versionId: string,
): Promise<void> {
    const counts: { lineId: string; amount: number }[] = [];
    for (const kpi of seed.kpis) {
        const row = cases.get(kpi.code) as KpiCase;
        const all = await readLines('director', versionId, kpi.code);
        const manager = all.find(l => l.kind === 'manager');
        if (!manager) throw new Error(`${kpi.code}: the revision has no manager line`);
        if (row.additive) {
            const partners = all.filter(l => l.kind === 'partner');
            await allocateByWeights(versionId, manager, partners, row.reweights);
        } else counts.push({ lineId: manager.id, amount: row.heads[0] - 1 });
    }
    if (counts.length > 0) await setManagerAmounts(versionId, counts);
}

// Drafts a failed run left behind are withdrawn; an approved plan stays (only the approvals service cancels it).
export async function withdrawOpenDrafts(plans: readonly PlanRef[]): Promise<void> {
    for (const plan of plans) {
        const { latest } = await versionStatus(plan.planId);
        if (latest.status === 'draft') await cancelDraft(latest.id);
    }
}
