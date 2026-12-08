import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { adminGql } from '../../helpers/api';
import { runSql } from '../erp-documents/seed';
import { directorToken } from './setup';

const DIRECTOR_EMAIL = 'nikolai.director@mivend.dev';
const DIRECTOR_ERP_ID = 'e2e-split-director';
const STACK_DIR = resolve(__dirname, '../../../../apps/server/.e2e-stack');

export interface SaleLine {
    customerId: string;
    productId: string;
    at: string;
    amount: string;
    quantity: string;
}

const ledgerFile = (): string =>
    resolve(STACK_DIR, `analytics-${process.env.E2E_DB_NAME}.sales-lines.json`);

// The analytics double counts these lines for basis SALES slices; analytics gets its own data from its own stream.
export const writeSaleLines = (lines: SaleLine[]): void =>
    writeFileSync(ledgerFile(), JSON.stringify(lines));
export const removeSaleLines = (): void => rmSync(ledgerFile(), { force: true });

// Plan lines need a head and an assignee with an ERP id; the id is ERP-owned, so the throwaway database gets it directly.
export const setDirectorErpId = (erpId: string | null): void =>
    runSql(
        `UPDATE administrator SET "customFieldsErpid" = ${erpId ? `'${erpId}'` : 'NULL'}
         WHERE "emailAddress" = '${DIRECTOR_EMAIL}';`,
    );
export const linkDirector = (): void => setDirectorErpId(DIRECTOR_ERP_ID);
export const unlinkDirector = (): void => setDirectorErpId(null);

async function director<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    return (await adminGql<T>(query, variables, await directorToken())).data;
}

export async function assignDirector(territoryId: string): Promise<void> {
    const me = await director<{ activeAdministrator: { id: string } }>(
        '{ activeAdministrator { id } }',
    );
    await director(
        'mutation($t: ID!, $a: ID!) { setTerritoryAssignee(territoryId: $t, administratorId: $a) { id } }',
        { t: territoryId, a: me.activeAdministrator.id },
    );
}

export async function setProductNameRule(territoryId: string, namePart: string): Promise<void> {
    await director(
        `mutation($t: ID!, $r: [TerritoryProductRuleInput!]!) {
            setTerritoryProductRules(territoryId: $t, rules: $r) { id }
        }`,
        { t: territoryId, r: [{ exclude: false, filter: { namePart } }] },
    );
}

export async function createCurrentMonthSalesPlan(
    territoryId: string,
    kpiCode: string,
): Promise<{ planId: string; versionId: string }> {
    const now = new Date();
    const day = (date: number): string =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + date, 1))
            .toISOString()
            .slice(0, 10);
    const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))
        .toISOString()
        .slice(0, 10);
    const data = await director<{
        createSalesPlan: { id: string; latestVersion: { id: string } };
    }>(
        `mutation($input: CreateSalesPlanInput!) {
            createSalesPlan(input: $input) { id latestVersion { id } }
        }`,
        {
            input: {
                territoryId,
                periodStart: `${day(0)}T00:00:00.000Z`,
                periodEnd: `${lastDay}T00:00:00.000Z`,
                basis: 'sales',
                kpiCodes: [kpiCode],
            },
        },
    );
    return { planId: data.createSalesPlan.id, versionId: data.createSalesPlan.latestVersion.id };
}

export interface PlanFactRow {
    lineId: string;
    kind: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    unavailableReason: string | null;
}

// Sets every line of the tree to one amount (one child per level), then reads plan, fact and gap of each line.
export async function setAmountsAndReadFact(
    versionId: string,
    metric: string,
    amount: number,
): Promise<PlanFactRow[]> {
    const kinds = new Map<string, string>();
    const parents: Array<string | null> = [null];
    for (let parent = parents.shift(); parent !== undefined; parent = parents.shift()) {
        const found = await director<{ salesPlanLines: Array<{ id: string; kind: string }> }>(
            `query($v: ID!, $m: String!, $p: ID) {
                salesPlanLines(versionId: $v, metric: $m, parentLineId: $p) { id kind }
            }`,
            { v: versionId, m: metric, p: parent },
        );
        for (const line of found.salesPlanLines) {
            kinds.set(line.id, line.kind);
            parents.push(line.id);
        }
    }
    await director(
        `mutation($v: ID!, $c: [SalesPlanLineChangeInput!]!) {
            updateSalesPlanLines(versionId: $v, changes: $c) { id }
        }`,
        { v: versionId, c: [...kinds.keys()].map(lineId => ({ lineId, targetAmount: amount, amount })) },
    );
    const rows: PlanFactRow[] = [];
    for (const parent of [null, ...kinds.keys()]) {
        const fact = await director<{
            salesPlanFact: { rows: Array<Omit<PlanFactRow, 'kind'>> };
        }>(
            `query($v: ID!, $p: ID) {
                salesPlanFact(versionId: $v, parentLineId: $p) {
                    rows { lineId plan fact gap unavailableReason }
                }
            }`,
            { v: versionId, p: parent },
        );
        rows.push(
            ...fact.salesPlanFact.rows.map(r => ({ ...r, kind: kinds.get(r.lineId) ?? '' })),
        );
    }
    return rows;
}
