import { beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { SalesChannel, Territory } from '@mivend/plugin-territories';
import { createTestConnection } from 'shared';

import { CompanyCountChannelService } from '../../company-count/company-count-channels.service';
import { CompanyWeightFactService } from '../../company-weight-fact.service';
import { SalesPlanCompanyAssignment } from '../../entities/sales-plan-company-assignment.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanKpiService } from '../../sales-plan-kpi.service';
import {
    company,
    createCompanyPlan,
    ctx,
    f,
    useCompanyFixture,
    versionOf,
} from './company-plan-fixture';

// Real Postgres: the company line of a count KPI is one row per channel, facts from a fake count reader.
useCompanyFixture();

const conn = () => createTestConnection(f.dataSource);
let code: string;
let versionId: number;
let facts: Map<number, number | null>;
let scope: { kind: string };
let sequence = 0;

const channel = async (name: string): Promise<number> =>
    Number(
        (
            await f.dataSource
                .getRepository(SalesChannel)
                .save(new SalesChannel({ name, active: true }))
        ).id,
    );
const territory = async (name: string, channelId: number, type = 'primary'): Promise<number> =>
    Number(
        (
            await f.dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId: 'dept-1',
                    channelId,
                    headAdministratorId: '1',
                    type: type as never,
                }),
            )
        ).id,
    );

// A territory plan of the month with its top line; `none` leaves the territory without one.
async function territoryPlan(territoryId: number, fact: number | null, status = 'approved') {
    const plan = await f.dataSource.getRepository(SalesPlan).save(
        new SalesPlan({
            number: `tp-${++sequence}`,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            departmentErpId: 'dept-1',
            ownerAdministratorId: '1',
            territoryId,
        }),
    );
    const version = await f.dataSource.getRepository(SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: plan.id as number,
            versionNumber: 1,
            status: status as never,
            basis: 'sales',
            snapshot: { kpis: { [code]: { unit: 'count' } }, sets: {} } as never,
            createdByAdministratorId: '1',
        }),
    );
    await f.dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            versionId: version.id as number,
            parentLineId: null,
            kind: 'department',
            subjectId: 'dept-1',
            metric: code,
            targetAmount: 1,
            proposalAmount: null,
            amount: 1,
        }),
    );
    if (status === 'approved') {
        await f.dataSource
            .getRepository(SalesPlan)
            .update(plan.id as number, { effectiveVersionId: version.id as number });
    }
    facts.set(territoryId, fact);
}

const assign = (territoryId: number, amount: number) =>
    f.dataSource
        .getRepository(SalesPlanCompanyAssignment)
        .save(new SalesPlanCompanyAssignment({ versionId, territoryId, metric: code, amount }));

const service = (): CompanyCountChannelService =>
    new CompanyCountChannelService(
        conn(),
        { resolve: async () => scope } as never,
        new CompanyWeightFactService(conn(), {} as never),
        {
            read: async (_c: unknown, input: { plan: { territoryId: number } }) => () => ({
                fact: facts.get(input.plan.territoryId) ?? null,
                reason: 'analytics unavailable',
                outside: null,
            }),
        } as never,
    );

beforeEach(async () => {
    await f.dataSource.query(
        'TRUNCATE territory, sales_channel, sales_plan_company_assignment RESTART IDENTITY CASCADE',
    );
    facts = new Map();
    scope = { kind: 'all' };
    code = (
        await new SalesPlanKpiService(conn()).create(ctx, {
            name: 'Active base',
            unit: 'count',
            additive: false,
            countThresholdAmount: 500,
        })
    ).code;
    versionId = await versionOf(
        await createCompanyPlan({
            kpiCodes: ['turnover', code],
            companyLines: [company('org-1', 1)],
        }),
    );
});

const rows = async (read = true) =>
    (await service().read(ctx, versionId, read)).map(r => [
        r.channelName,
        r.territories,
        r.target,
        r.fact,
        r.unavailableReason,
    ]);

describe('company count per channel', () => {
    it('sums inside a channel only, never across channels, and skips a channel without territory', async () => {
        const [retail, wholesale] = [await channel('Retail'), await channel('Wholesale')];
        await channel('Empty');
        const [r1, r2] = [await territory('R1', retail), await territory('R2', retail)];
        const [w1, w2] = [await territory('W1', wholesale), await territory('W2', wholesale)];
        await territory('P', wholesale, 'product');
        for (const [id, fact] of [
            [r1, 10],
            [r2, 5],
            [w1, 7],
            [w2, 3],
        ] as const) {
            await territoryPlan(id, fact);
        }
        for (const [id, amount] of [
            [r1, 12],
            [r2, 6],
            [w1, 8],
            [w2, 4],
        ] as const) {
            await assign(id, amount);
        }
        expect(await rows()).toEqual([
            ['Retail', 2, 18, 15, null],
            ['Wholesale', 2, 12, 10, null],
        ]);
    });

    it('gives the reason for a channel with a territory without an approved plan, not a partial figure', async () => {
        const [retail, wholesale] = [await channel('Retail'), await channel('Wholesale')];
        await territoryPlan(await territory('R1', retail), 4);
        await territoryPlan(await territory('W1', wholesale), 7);
        await territoryPlan(await territory('W2', wholesale), 3, 'draft');
        expect(await rows()).toEqual([
            ['Retail', 1, 0, 4, null],
            ['Wholesale', 2, 0, null, 'territory without plan'],
        ]);
    });

    it('counts a territory once when closed plans sit beside its live one', async () => {
        const retail = await channel('Retail');
        const r1 = await territory('R1', retail);
        await territoryPlan(r1, 99, 'cancelled');
        await territoryPlan(r1, 99, 'rejected');
        await territoryPlan(r1, 6);
        expect(await rows()).toEqual([['Retail', 1, 0, 6, null]]);
    });

    it('keeps the reason of a territory whose count is unavailable and of a viewer without analytics', async () => {
        const retail = await channel('Retail');
        await territoryPlan(await territory('R1', retail), null);
        expect(await rows()).toEqual([['Retail', 1, 0, null, 'analytics unavailable']]);
        expect(await rows(false)).toEqual([['Retail', 1, 0, null, 'no analytics right']]);
    });

    it('is for the company-wide scope only', async () => {
        scope = { kind: 'department' };
        await expect(service().read(ctx, versionId, true)).rejects.toThrow(ForbiddenError);
    });
});
