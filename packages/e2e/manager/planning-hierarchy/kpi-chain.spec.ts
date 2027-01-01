import { test, expect } from '@playwright/test';

import {
    createCompanyPlan,
    financialModelId,
    planVisibleTo,
    readAssignments,
    readGap,
    versionStatus,
    type PlanRef,
} from '../../fixtures/planning-hierarchy/api';
import { approveAllParts, describeParts } from '../../fixtures/planning-hierarchy/approval';
import { revise } from '../../fixtures/planning-hierarchy/edits';
import { companyProblems } from '../../fixtures/planning-hierarchy/company-expectations';
import { expectationOf, territoryProblems } from '../../fixtures/planning-hierarchy/expectations';
import { casesOf, type KpiCase } from '../../fixtures/planning-hierarchy/kpi-cases';
import { removeSeed, seedHierarchy, type Hierarchy } from '../../fixtures/planning-hierarchy/seed';
import { setAssignments } from '../../fixtures/planning-hierarchy/api';
import {
    createTerritoryPlans,
    planTerritory,
    redistribute,
    withdrawOpenDrafts,
} from '../../fixtures/planning-hierarchy/territory-plans';
import { readTree } from '../../fixtures/planning-hierarchy/territory-read';
import { personProblems } from '../../fixtures/planning-hierarchy/person-expectations';

const RUN = process.env.E2E_DB_NAME?.replace(/\D/g, '') || String(Date.now());
const INDEXES = [0, 1, 2] as const;

// One seed, one month, one loop over the KPI registry; the result of every approval is simulated (no live Work).
test.describe
    .serial('planning hierarchy: every KPI through the chain @on:manager-general-director', () => {
    let seed: Hierarchy;
    let cases: ReadonlyMap<string, KpiCase>;
    let company: PlanRef;
    let plans: PlanRef[] = [];
    const versions = new Map<number, string>();

    test.beforeAll(async () => {
        test.setTimeout(300_000);
        seed = await seedHierarchy(RUN);
        cases = casesOf(seed.kpis);
    });

    test.afterAll(async () => {
        await withdrawOpenDrafts([...(company ? [company] : []), ...plans]);
        await removeSeed(seed);
    });

    test('the company plan holds one figure per KPI and goes through approval', async () => {
        test.setTimeout(600_000);
        company = await createCompanyPlan(
            await financialModelId(),
            seed.month,
            seed.kpis.map(k => ({
                metric: k.code,
                amount: (cases.get(k.code) as KpiCase).company,
            })),
        );
        await setAssignments(
            company.versionId,
            seed.kpis.flatMap(k =>
                seed.territories.map((t, i) => ({
                    territoryId: t.id,
                    metric: k.code,
                    amount: (cases.get(k.code) as KpiCase).heads[i],
                })),
            ),
        );
        const given = await readAssignments(seed.month.key, company.versionId);
        const problems: string[] = [];
        for (const kpi of seed.kpis) {
            const row = cases.get(kpi.code) as KpiCase;
            seed.territories.forEach((t, i) => {
                const one = given.filter(g => g.metric === kpi.code && g.territoryId === t.id);
                if (one.length !== 1 || one[0].amount !== row.heads[i])
                    problems.push(`${kpi.code}: assignment of ${t.name} is ${JSON.stringify(one)}`);
            });
            const lines = await readTree('director', company.versionId, kpi.code);
            if (
                lines.length !== 1 ||
                lines[0].kind !== 'company' ||
                lines[0].amount !== row.company
            )
                problems.push(
                    `${kpi.code}: want one company line of ${row.company}, got ${JSON.stringify(lines.map(l => [l.kind, l.amount]))}`,
                );
        }
        expect(problems).toEqual([]);

        await approveAllParts([company.versionId]);
        const status = await versionStatus(company.planId);
        expect(status.latest.status, await describeParts(company.versionId)).toBe('approved');
        expect(await planVisibleTo('manager', company.planId)).toBe(false);
    });

    test('heads split their share over managers and partners, every part approved', async () => {
        test.setTimeout(900_000);
        plans = await createTerritoryPlans(seed);
        for (const i of INDEXES) await planTerritory(seed, cases, i, plans[i]);
        await approveAllParts(plans.map(p => p.versionId));
        for (const plan of plans) {
            const status = await versionStatus(plan.planId);
            expect(status.latest.status, await describeParts(plan.versionId)).toBe('approved');
            versions.set(plans.indexOf(plan), status.effectiveVersionId ?? plan.versionId);
        }
        const problems: string[] = [];
        for (const kpi of seed.kpis) {
            const row = cases.get(kpi.code) as KpiCase;
            for (const i of INDEXES) {
                const roots = await readTree('director', versions.get(i) as string, kpi.code);
                const want = expectationOf(kpi, row, i, seed.territories[i]);
                problems.push(...territoryProblems(kpi, row, want, roots, seed.territories[i]));
            }
        }
        expect(problems).toEqual([]);
    });

    test('each person reads the own plan and fact, the company totals hold', async () => {
        test.setTimeout(600_000);
        const problems: string[] = [];
        for (const kpi of seed.kpis) {
            const row = cases.get(kpi.code) as KpiCase;
            problems.push(
                ...(await personProblems(kpi, row, seed, versions)),
                ...(await companyProblems(kpi, row, seed, company, versions)),
            );
        }
        const gap = await readGap(seed.month.key);
        expect(gap.companyPlanNumber).not.toBeNull();
        for (const kpi of seed.kpis) {
            const row = cases.get(kpi.code) as KpiCase;
            const one = gap.kpis.find(g => g.metric === kpi.code);
            const given = row.heads.reduce((a, b) => a + b, 0);
            if (!one) problems.push(`${kpi.code}: no row in the company gap`);
            else if (one.assignedToHeads !== given || one.notAssigned !== row.company - given)
                problems.push(`${kpi.code}: gap ${JSON.stringify(one)}, want assigned ${given}`);
            else if (row.additive && one.departmentsAmount !== given)
                problems.push(
                    `${kpi.code}: departments hold ${one.departmentsAmount}, want ${given}`,
                );
        }
        expect(problems).toEqual([]);
    });

    test('a re-distribution after a change leaves no stale sums', async () => {
        test.setTimeout(900_000);
        const first = plans[0];
        const before = versions.get(0) as string;
        const next = await revise(first.planId, 'e2e re-distribution');
        await redistribute(seed, cases, next);
        await approveAllParts([next]);
        const status = await versionStatus(first.planId);
        expect(status.latest.status, await describeParts(next)).toBe('approved');
        expect(status.effectiveVersionId).toBe(next);
        expect(next).not.toBe(before);
        versions.set(0, next);

        const problems: string[] = [];
        for (const kpi of seed.kpis) {
            const row = cases.get(kpi.code) as KpiCase;
            const roots = await readTree('director', next, kpi.code);
            const want = expectationOf(kpi, row, 0, seed.territories[0]);
            if (!row.additive) want.manager = row.heads[0] - 1;
            problems.push(...territoryProblems(kpi, row, want, roots, seed.territories[0]));
            if (row.additive) {
                const partners = roots.flatMap(function walk(n): typeof roots {
                    return n.kind === 'partner' ? [n] : n.children.flatMap(walk);
                });
                if (!(partners[2].amount > partners[0].amount))
                    problems.push(
                        `${kpi.code}: the third partner holds ${partners[2].amount}, not more than the first ${partners[0].amount}`,
                    );
            }
            problems.push(...(await companyProblems(kpi, row, seed, company, versions)));
        }
        expect(problems).toEqual([]);
    });
});
