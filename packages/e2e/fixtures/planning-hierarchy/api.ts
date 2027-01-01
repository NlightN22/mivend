import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { MANAGER_ACCOUNTS } from '../accounts';
import type { KpiDef } from './kpi-cases';
import type { RawFact, RawLine } from './tree';

export type Who = 'director' | 'manager';
const ACCOUNT = { director: MANAGER_ACCOUNTS.generalDirector, manager: MANAGER_ACCOUNTS.manager };

export async function gql<T>(
    who: Who,
    query: string,
    variables?: Record<string, unknown>,
): Promise<T> {
    const token = await adminTokenFor(ACCOUNT[who].username, ACCOUNT[who].password);
    return (await adminGql<T>(query, variables, token)).data;
}

export async function registry(): Promise<KpiDef[]> {
    const data = await gql<{ salesPlanKpis: KpiDef[] }>(
        'director',
        '{ salesPlanKpis { code name unit additive factSource } }',
    );
    return data.salesPlanKpis;
}

export async function financialModelId(): Promise<string> {
    const data = await gql<{ planningModels: { items: { id: string }[] } }>(
        'director',
        `{ planningModels(options: { kindCode: "financial", active: true }) { items { id } } }`,
    );
    const [model] = data.planningModels.items;
    if (!model) throw new Error('No active financial planning model');
    return model.id;
}

export interface PlanRef {
    planId: string;
    versionId: string;
}

export async function createCompanyPlan(
    modelId: string,
    month: { start: string; end: string },
    lines: { metric: string; amount: number }[],
): Promise<PlanRef> {
    const data = await gql<{ createSalesPlan: { id: string; latestVersion: { id: string } } }>(
        'director',
        `mutation($i: CreateSalesPlanInput!) { createSalesPlan(input: $i) { id latestVersion { id } } }`,
        {
            i: {
                modelId,
                periodStart: `${month.start}T00:00:00.000Z`,
                periodEnd: `${month.end}T00:00:00.000Z`,
                basis: 'sales',
                kpiCodes: lines.map(l => l.metric),
                companyLines: lines.map(l => ({
                    companyErpId: 'all-companies',
                    metric: l.metric,
                    amount: l.amount,
                })),
            },
        },
    );
    return { planId: data.createSalesPlan.id, versionId: data.createSalesPlan.latestVersion.id };
}

export async function createTerritoryPlan(
    territoryId: string,
    month: { start: string; end: string },
    kpiCodes: string[],
): Promise<PlanRef> {
    const data = await gql<{ createSalesPlan: { id: string; latestVersion: { id: string } } }>(
        'director',
        `mutation($i: CreateSalesPlanInput!) { createSalesPlan(input: $i) { id latestVersion { id } } }`,
        {
            i: {
                territoryId,
                periodStart: `${month.start}T00:00:00.000Z`,
                periodEnd: `${month.end}T00:00:00.000Z`,
                basis: 'sales',
                kpiCodes,
            },
        },
    );
    return { planId: data.createSalesPlan.id, versionId: data.createSalesPlan.latestVersion.id };
}

export interface Assignment {
    territoryId: string;
    metric: string;
    amount: number;
}

export async function setAssignments(versionId: string, items: Assignment[]): Promise<void> {
    await gql(
        'director',
        `mutation($v: ID!, $i: [SalesPlanCompanyAssignmentInput!]!) {
            setSalesPlanCompanyAssignments(versionId: $v, items: $i) { metric }
        }`,
        { v: versionId, i: items },
    );
}

export async function readAssignments(month: string, versionId: string): Promise<Assignment[]> {
    const data = await gql<{ salesPlanCompanyAssignments: Assignment[] }>(
        'director',
        `query($m: String!, $v: ID) {
            salesPlanCompanyAssignments(month: $m, versionId: $v) { territoryId metric amount }
        }`,
        { m: month, v: versionId },
    );
    return data.salesPlanCompanyAssignments;
}

export interface GapKpi {
    metric: string;
    companyAmount: number;
    departmentsAmount: number;
    assignedToHeads: number;
    notAssigned: number;
}

export async function readGap(
    month: string,
): Promise<{ companyPlanNumber: string | null; kpis: GapKpi[] }> {
    const data = await gql<{
        salesPlanCompanyGap: { companyPlanNumber: string | null; kpis: GapKpi[] };
    }>(
        'director',
        `query($m: String!) {
            salesPlanCompanyGap(month: $m) {
                companyPlanNumber
                kpis { metric companyAmount departmentsAmount assignedToHeads notAssigned }
            }
        }`,
        { m: month },
    );
    return data.salesPlanCompanyGap;
}

const LINES = `query($v: ID!, $m: String!, $p: ID) {
    salesPlanLines(versionId: $v, metric: $m, parentLineId: $p) {
        id parentLineId kind subjectId metric amount allocated reserve
    }
}`;

export async function readLines(who: Who, versionId: string, metric: string): Promise<RawLine[]> {
    const all: RawLine[] = [];
    const parents: Array<string | null> = [null];
    for (let parent = parents.shift(); parent !== undefined; parent = parents.shift()) {
        const found = await gql<{ salesPlanLines: RawLine[] }>(who, LINES, {
            v: versionId,
            m: metric,
            p: parent,
        });
        all.push(...found.salesPlanLines);
        parents.push(...found.salesPlanLines.map(l => l.id));
    }
    return all;
}

export async function readFacts(
    who: Who,
    versionId: string,
    lines: readonly RawLine[],
): Promise<RawFact[]> {
    const rows: RawFact[] = [];
    for (const parent of [null, ...lines.map(l => l.id)]) {
        const found = await gql<{ salesPlanFact: { rows: RawFact[] } }>(
            who,
            `query($v: ID!, $p: ID) {
                salesPlanFact(versionId: $v, parentLineId: $p) {
                    rows { lineId fact unavailableReason }
                }
            }`,
            { v: versionId, p: parent },
        );
        rows.push(...found.salesPlanFact.rows);
    }
    return rows;
}

export async function versionStatus(
    planId: string,
): Promise<{ latest: { id: string; status: string }; effectiveVersionId: string | null }> {
    const data = await gql<{
        salesPlan: {
            effectiveVersionId: string | null;
            latestVersion: { id: string; status: string };
        };
    }>(
        'director',
        'query($id: ID!) { salesPlan(id: $id) { effectiveVersionId latestVersion { id status } } }',
        { id: planId },
    );
    return {
        latest: data.salesPlan.latestVersion,
        effectiveVersionId: data.salesPlan.effectiveVersionId,
    };
}

export async function planVisibleTo(who: Who, planId: string): Promise<boolean> {
    const data = await gql<{ salesPlan: { id: string } | null }>(
        who,
        'query($id: ID!) { salesPlan(id: $id) { id } }',
        { id: planId },
    );
    return data.salesPlan !== null;
}
